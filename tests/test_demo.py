"""Demo mode: sample data in memory, strictly apart from the real data."""
from datetime import date, timedelta

from homeassistant.core import HomeAssistant

from custom_components.haushaltsbuch.const import DOMAIN
from custom_components.haushaltsbuch.demo import build, name_key
from custom_components.haushaltsbuch.engine import forecast, period_finder

from .test_init import _item, _setup


def test_name_key_matches_the_panel():
    assert name_key("Stadtwerke Musterstadt") == "stadtwerke musterstadt"
    assert name_key("Arbeitgeber GmbH") == "arbeitgeber"
    assert name_key("Mobilfunk GmbH") == "mobilfunk"


def test_demo_book_is_complete_and_forecasts():
    today = date(2026, 12, 3)
    for lang in ("de", "en"):
        book, ledger = build("anna", today, lang)
        items = book.own_items("anna")
        assert len(items) == 14
        settings = book.user("anna")["settings"]
        salary = book.data["items"][settings["salary_item_id"]]
        assert salary["direction"] == "income" and settings["setup_done"]
        assert book.user("anna")["balance"] == 1874.20
        budgets = [i for i in items if i["schedule"]["frequency"] == "budget"]
        assert any(i.get("spendings") for i in budgets)
        rows = ledger.rows("anna")
        assert len(rows) > 300 and rows[-1][0] < today.isoformat()
        finder = period_finder(items, salary["id"], today - timedelta(days=62), today + timedelta(days=90))
        days = forecast(items, today, today + timedelta(days=60), 1874.20, today, today, finder)
        assert any(e.item_id == salary["id"] for d in days for e in d.entries)


def test_demo_is_the_same_for_the_same_day():
    a, _ = build("anna", date(2026, 12, 3))
    b, _ = build("anna", date(2026, 12, 3))
    strip = lambda book: sorted((i["name"], i["amount"], len(i.get("spendings") or [])) for i in book.own_items("anna"))
    assert strip(a) == strip(b)


async def test_demo_calls_never_touch_the_real_data(hass: HomeAssistant, hass_ws_client) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)

    async def call(payload):
        await client.send_json_auto_id(payload)
        return await client.receive_json()

    today = date.today()
    assert (await call({"type": f"{DOMAIN}/item/save", "item": _item(today)}))["success"]
    assert (await call({"type": f"{DOMAIN}/demo/start", "language": "de"}))["success"]

    demo_state = (await call({"type": f"{DOMAIN}/state", "demo": True}))["result"]
    assert len(demo_state["items"]) == 14
    assert "Gehalt" in {i["name"] for i in demo_state["items"]}
    # Writing in the demo changes only the demo.
    res = await call({"type": f"{DOMAIN}/item/save", "demo": True, "item": {**_item(today), "name": "Nur Demo"}})
    assert res["success"]
    rows = (await call({"type": f"{DOMAIN}/ledger/rows", "demo": True}))["result"]["rows"]
    assert len(rows) > 300

    real = (await call({"type": f"{DOMAIN}/state"}))["result"]
    assert [i["name"] for i in real["items"]] == [_item(today)["name"]]
    assert (await call({"type": f"{DOMAIN}/ledger/rows"}))["result"]["rows"] == []
    assert hass.data[DOMAIN].book.data["items"].keys() == {i["id"] for i in real["items"]}

    # Backups belong to the real data.
    res = await call({"type": f"{DOMAIN}/backup/list", "demo": True})
    assert not res["success"]
    assert (await call({"type": f"{DOMAIN}/backup/create", "reason": "csv_import", "demo": True}))["result"] == {"id": "demo"}

    # A new start begins from scratch; stop throws it away.
    assert (await call({"type": f"{DOMAIN}/demo/start"}))["success"]
    names = {i["name"] for i in (await call({"type": f"{DOMAIN}/state", "demo": True}))["result"]["items"]}
    assert "Nur Demo" not in names
    assert (await call({"type": f"{DOMAIN}/demo/stop"}))["result"] == {"stopped": True}
    assert (await call({"type": f"{DOMAIN}/demo/stop"}))["result"] == {"stopped": False}
