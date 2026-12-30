"""Demo mode: sample data to try the app without entering anything.

The demo lives in memory only, one per user, and is never saved. The panel
marks its WebSocket calls with ``demo: true``; those calls then work on a
``DemoData`` instead of the real book (see websocket_api._handler). The real
data, the sensors and the calendar never see the demo.
"""
from __future__ import annotations

import random
import re
from datetime import date, timedelta
from typing import Any

from .engine import nominal_dates, nth_weekday
from .ledger import FIELDS as LEDGER_FIELDS, Ledger
from .store import Book

DEMO_KEY = "haushaltsbuch_demos"
IBAN = "DE89370400440532013000"  # the usual example IBAN, not a real account

_LEGAL = re.compile(r"\b(gmbh( & co\.? kg)?|ag|se|kg|e\.?\s?v\.?|aktiengesellschaft|deutschland|europe|sales|mbh)\b\.?", re.I)


def name_key(name: str) -> str:
    """Same as nameKey() in bank-import.js: the payee part of an "n:" key."""
    text = _LEGAL.sub("", name.lower())
    text = re.sub(r"[^a-zäöüß ]", " ", text)
    return " ".join([w for w in text.split() if len(w) > 2][:2])


class DemoData:
    """Stands in for HaushaltsbuchData while the demo runs: same book API, nothing saved."""

    def __init__(self, user_id: str, today: date, language: str = "de") -> None:
        self.language = "de" if (language or "de").startswith("de") else "en"
        self.book, self.ledger = build(user_id, today, self.language)

    async def async_changed(self) -> None:
        """Nothing to save and no entity to update."""

    async def async_ledger_changed(self) -> None:
        """Nothing to save."""

    async def async_backup(self, reason: str) -> str:
        """The CSV import asks for a backup first; the demo has nothing to back up."""
        return "demo"


def get(hass, user_id: str, today: date, language: str | None = None, fresh: bool = False) -> DemoData:
    """The user's running demo; a new one when there is none (or `fresh`)."""
    demos: dict[str, DemoData] = hass.data.setdefault(DEMO_KEY, {})
    if fresh or user_id not in demos:
        demos[user_id] = DemoData(user_id, today, language or hass.config.language or "de")
    return demos[user_id]


def stop(hass, user_id: str) -> bool:
    return hass.data.setdefault(DEMO_KEY, {}).pop(user_id, None) is not None


def _texts(lang: str) -> dict[str, Any]:
    de = lang == "de"
    return {
        "salary": ("Gehalt" if de else "Salary", "Gehalt" if de else "Salary", "Arbeitgeber GmbH" if de else "Employer Ltd"),
        "rent": ("Miete" if de else "Rent", "Wohnen" if de else "Housing", "Hausverwaltung Schmidt" if de else "Property Management Smith"),
        "power": ("Strom" if de else "Electricity", "Strom" if de else "Electricity", "Stadtwerke Musterstadt" if de else "City Utilities"),
        "net": ("Internet", "Internet & Telefon" if de else "Internet & Phone", "Netzanbieter GmbH" if de else "Broadband Provider"),
        "phone": ("Handy" if de else "Mobile phone", "Internet & Telefon" if de else "Internet & Phone", "Mobilfunk GmbH" if de else "Mobile Network"),
        "tv": ("Rundfunkbeitrag (GEZ)" if de else "TV licence", "Rundfunk" if de else "TV & Streaming", "Beitragsservice" if de else "TV Licensing"),
        "car": ("Kfz-Versicherung" if de else "Car insurance", "Versicherungen" if de else "Insurance", "Autoversicherung AG" if de else "Car Insurance Co"),
        "tyres": ("Räderwechsel" if de else "Tyre change", "Auto" if de else "Car"),
        "hair": ("Friseur" if de else "Hairdresser", "Gesundheit & Pflege" if de else "Health & Care"),
        "bonus": ("Bonus", "Einnahmen" if de else "Income"),
        "solar": ("Photovoltaik" if de else "Solar feed-in", "Photovoltaik" if de else "Solar", "Netzbetreiber Einspeisung" if de else "Grid Operator Feed-in"),
        "food": ("Lebensmittel" if de else "Groceries", "Lebensmittel" if de else "Groceries"),
        "fuel": ("Tanken" if de else "Fuel", "Auto" if de else "Car"),
        "misc": ("Ungeplantes" if de else "Unplanned", "Sonstiges" if de else "Other"),
        "shops": {
            "food": ["Supermarkt Frisch", "Discounter Nord", "Bäckerei Korn"] if de else ["Fresh Supermarket", "Discount Store North", "Corner Bakery"],
            "fuel": ["Tankstelle am Ring"] if de else ["Ring Road Filling Station"],
            "eat": ["Restaurant Olive", "Pizzeria Da Marco"] if de else ["Olive Restaurant", "Pizzeria Da Marco"],
            "drug": ["Drogerie Sonne"] if de else ["Sun Drugstore"],
            "shop": ["Online-Versand"] if de else ["Online Shop"],
        },
        "bank": {
            "income": ("Einnahmen", "Gehalt") if de else ("Income", "Salary"),
            "rent": ("Wohnen", "Miete") if de else ("Housing", "Rent"),
            "power": ("Wohnen", "Strom") if de else ("Housing", "Electricity"),
            "comm": ("Kommunikation", "Internet & Telefon") if de else ("Communication", "Internet & Phone"),
            "tv": ("Wohnen", "Rundfunk") if de else ("Housing", "TV licence"),
            "insurance": ("Versicherungen", "Kfz-Versicherung") if de else ("Insurance", "Car insurance"),
            "food": ("Lebenshaltung", "Lebensmittel") if de else ("Living", "Groceries"),
            "fuel": ("Mobilität", "Tanken") if de else ("Transport", "Fuel"),
            "eat": ("Freizeit", "Restaurant") if de else ("Leisure", "Restaurants"),
            "drug": ("Lebenshaltung", "Drogerie") if de else ("Living", "Drugstore"),
            "shop": ("Einkaufen", "Online-Shopping") if de else ("Shopping", "Online shopping"),
            "solar": ("Einnahmen", "Sonstige Einnahmen") if de else ("Income", "Other income"),
        },
    }


def build(user_id: str, today: date, lang: str = "de") -> tuple[Book, Ledger]:
    """A household that has used the app for about a year."""
    t = _texts(lang)
    rnd = random.Random(f"{today.isoformat()}-{lang}")
    book = Book()
    ledger = Ledger()
    year_ago = today - timedelta(days=400)
    month_ago = today.replace(day=1)
    note = "Beispiel" if lang == "de" else "Sample"

    def save(name, category, icon, amount, schedule, start=year_ago, direction="expense", payee=None, **extra) -> str:
        item = {
            "name": name, "direction": direction, "amount": amount, "category": category, "icon": icon,
            "start_date": start.isoformat(), "schedule": schedule, "note": note, **extra,
        }
        if payee:
            item["bank_keys"] = [f"n:{name_key(payee)}|{direction}"]
        return book.save_item(user_id, item)

    monthly = {"frequency": "monthly", "interval": 1}
    salary = save(t["salary"][0], t["salary"][1], "mdi:briefcase", 2700, {**monthly, "weekday": 3, "week": -1},
                  direction="income", payee=t["salary"][2], certainty="sicher", weekend_shift="previous")
    save(t["rent"][0], t["rent"][1], "mdi:home-city", 850, monthly, start=year_ago.replace(day=1), payee=t["rent"][2], certainty="sicher")
    save(t["power"][0], t["power"][1], "mdi:flash", 74, monthly, start=year_ago.replace(day=10), payee=t["power"][2])
    save(t["net"][0], t["net"][1], "mdi:router-wireless", 40, monthly, start=year_ago.replace(day=7), payee=t["net"][2], certainty="sicher")
    save(t["phone"][0], t["phone"][1], "mdi:cellphone", 25, monthly, start=year_ago.replace(day=23), payee=t["phone"][2])
    save(t["tv"][0], t["tv"][1], "mdi:radio-tower", 55.08 if lang == "de" else 14.54, {"frequency": "monthly", "interval": 3 if lang == "de" else 1},
         start=year_ago.replace(day=15), payee=t["tv"][2], certainty="sicher")
    insurance_due = (today + timedelta(days=60)).replace(day=1)
    save(t["car"][0], t["car"][1], "mdi:car", 420, {"frequency": "yearly", "interval": 1},
         start=insurance_due.replace(year=insurance_due.year - 1), payee=t["car"][2])
    save(t["tyres"][0], t["tyres"][1], "mdi:tire", 60, {"frequency": "fixed_dates", "interval": 1, "dates": ["04-01", "10-15"]}, date_tolerance_days=14)
    save(t["hair"][0], t["hair"][1], "mdi:content-cut", 28, {"frequency": "rolling", "interval": 6, "unit": "weeks"}, start=today - timedelta(days=30))
    save(t["bonus"][0], t["bonus"][1], "mdi:gift", 1200, {"frequency": "once", "interval": 1}, start=today + timedelta(days=55),
         direction="income", certainty="unsicher")
    save(t["solar"][0], t["solar"][1], "mdi:solar-power-variant", 85, monthly, start=year_ago.replace(day=5),
         direction="income", payee=t["solar"][2], amount_variance_pct=30, certainty="wahrscheinlich")
    food = save(t["food"][0], t["food"][1], "mdi:cart", 450, {"frequency": "budget", "interval": 1})
    fuel = save(t["fuel"][0], t["fuel"][1], "mdi:gas-station", 150, {"frequency": "budget", "interval": 1})
    misc = save(t["misc"][0], t["misc"][1], "mdi:shopping-outline", 0, {"frequency": "budget", "interval": 1})

    # Past dates are booked, except the last few days: they wait under "to confirm".
    yesterday = today - timedelta(days=1)
    for item in list(book.data["items"].values()):
        if item["schedule"]["frequency"] in ("budget", "rolling"):
            continue
        for due in nominal_dates(item, yesterday):
            if (today - due).days > 5:
                book.confirm(user_id, item["id"], due.isoformat(), "booked")

    # A year of bank transactions for the statistics.
    rows: list[list[Any]] = []
    bank = t["bank"]

    def row(day: date, amount: float, payee: str, kind: str, purpose: str = "") -> None:
        if day <= yesterday:
            rows.append([day.isoformat(), round(amount, 2), payee, bank[kind][0], bank[kind][1], IBAN, purpose])

    # From the first of the month 14 months ago, so last year's month is complete for comparisons.
    first = today.replace(day=1)
    for _ in range(14):
        first = (first - timedelta(days=1)).replace(day=1)
    start = month = first
    while month <= today:
        y, m = month.year, month.month
        row(nth_weekday(y, m, 3, -1), 2700, t["salary"][2], "income", "Lohn/Gehalt" if lang == "de" else "Salary")
        row(date(y, m, 1), -850, t["rent"][2], "rent", "Miete" if lang == "de" else "Rent")
        row(date(y, m, 10), -74, t["power"][2], "power", "Abschlag" if lang == "de" else "Instalment")
        row(date(y, m, 7), -40, t["net"][2], "comm")
        row(date(y, m, 23), -25, t["phone"][2], "comm")
        row(date(y, m, 5), round(rnd.uniform(40, 130), 2), t["solar"][2], "solar")
        if lang != "de" or m % 3 == year_ago.month % 3:
            row(date(y, m, 15), -(55.08 if lang == "de" else 14.54), t["tv"][2], "tv")
        if m == insurance_due.month:
            row(date(y, m, 1), -420, t["car"][2], "insurance")
        month = date(y + (m == 12), m % 12 + 1, 1)
    day = start
    while day <= yesterday:
        weekday = day.weekday()
        if weekday in (1, 4) or (weekday == 5 and rnd.random() < 0.4):
            row(day, -round(rnd.uniform(14, 92), 2), rnd.choice(t["shops"]["food"]), "food")
        if rnd.random() < 1 / 11:
            row(day, -round(rnd.uniform(52, 78), 2), t["shops"]["fuel"][0], "fuel")
        if weekday == 5 and rnd.random() < 0.35:
            row(day, -round(rnd.uniform(28, 74), 2), rnd.choice(t["shops"]["eat"]), "eat")
        if rnd.random() < 1 / 14:
            row(day, -round(rnd.uniform(6, 35), 2), t["shops"]["drug"][0], "drug")
        if rnd.random() < 1 / 20:
            row(day, -round(rnd.uniform(15, 120), 2), t["shops"]["shop"][0], "shop")
        day += timedelta(days=1)
    rows.sort(key=lambda r: r[0])
    ledger.add(user_id, [dict(zip(LEDGER_FIELDS, r)) for r in rows])

    # Shopping since the last payday went to the budgets, as if entered on the go.
    payday = nth_weekday(today.year, today.month, 3, -1)
    if payday > today:
        before = month_ago - timedelta(days=1)
        payday = nth_weekday(before.year, before.month, 3, -1)
    for r in rows:
        if r[0] < payday.isoformat():
            continue
        target = food if r[2] in t["shops"]["food"] else fuel if r[2] in t["shops"]["fuel"] else misc if r[2] in t["shops"]["shop"] else None
        if target:
            book.add_spending(user_id, target, r[0], -r[1], r[2])

    book.set_user_balance(user_id, 1874.20, today.isoformat())
    book.set_user_settings(user_id, {"salary_item_id": salary, "setup_done": True})
    return book, ledger
