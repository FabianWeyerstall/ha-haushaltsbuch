/* Haushaltsbuch panel – Tabs „Zeitleiste“ and „Kalender“: balance card, day entries, calendar month and day list.
 * Methods of the panel element, added to it in haushaltsbuch-panel.js. Plain ES module.
 */
import { tr, monthName, weekdayName, CERTAINTY, certaintyLabel, shortDate, shortDay, esc, iso, parseIso, today, addDays } from "./format.js";
import { scheduleLabel } from "./schedule.js";

export class TimelineView {
  /**
   * Main figure on top: what is left before the next payday (or at month end),
   * with two small tiles for the balance and this month's budgets below.
   */
  _renderBalanceCard() {
    const b = this._scopeBalance();
    const known = b.balance !== null && b.balance !== undefined;
    const days = this._hero?.days || [];
    const t = iso(today());
    const salary = this._salaryItem();
    const payIndex = salary ? days.findIndex((d) => d.date > t && d.entries.some((e) => e.item_id === salary.id && e.status !== "skipped")) : -1;
    const monthEnd = iso(new Date(today().getFullYear(), today().getMonth() + 1, 0));
    let target = null, label = "";
    if (payIndex > 0 && days[payIndex - 1].balance_likely !== null) {
      target = days[payIndex - 1];
      label = tr(`Frei bis zum Gehalt am ${shortDay(days[payIndex].date)}`, `Left before payday on ${shortDay(days[payIndex].date)}`);
    } else {
      target = [...days].reverse().find((d) => d.date <= monthEnd && d.balance_likely !== null) || null;
      label = tr(`Erwartet am Monatsende (${shortDay(monthEnd)})`, `Expected at month end (${shortDay(monthEnd)})`);
    }
    const account = this._isHousehold() ? tr("Haushaltskonto", "Household account") : tr("Kontostand", "Balance");
    const hero = known && target
      ? `<div class="card hero">
          <div class="label">${label}${this._help(salary
            ? tr(`Dein erwarteter Kontostand am Tag vor dem nächsten Gehalt (${salary.name}), mit allen sicheren und wahrscheinlichen Abbuchungen und dem Rest deiner Budgets bis dahin. „Vorsichtig“ zählt nur sichere Einnahmen.`, `Your expected balance the day before the next salary (${salary.name}), with all certain and likely debits and what is left of your budgets until then. “Cautious” counts certain income only.`)
            : tr("Dein erwarteter Kontostand am letzten Tag des Monats, mit allen sicheren und wahrscheinlichen Buchungen und dem Rest deiner Budgets. Kommt dein Gehalt am Monatsende, setze im Gehalts-Posten „Mein Monat beginnt mit dieser Einnahme“, dann steht hier, was bis zum Gehalt frei ist.", "Your expected balance on the last day of the month, with all certain and likely bookings and what is left of your budgets. If your salary comes at the end of the month, tick “My month starts with this income” in the salary entry to see what is left before payday."))}</div>
          <div class="hero-value ${target.balance_likely < 0 ? "neg" : ""}">${this._money(target.balance_likely, false, "hero")}</div>
          <div class="sub">${tr("nach allen Abbuchungen und Budgets bis dahin", "after all debits and budgets until then")} · ${tr("vorsichtig", "cautious")} ${this._money(target.balance_sure)}</div>
        </div>`
      : `<div class="card hero">
          <div class="label">${account}</div>
          <div class="sub">${tr("Trag deinen Kontostand ein, dann siehst du hier, was bis zum Gehalt oder Monatsende frei ist.", "Enter your balance to see what is left before payday or the end of the month.")}</div>
          <button data-action="edit-balance">${tr("Kontostand eintragen", "Enter balance")}</button>
        </div>`;
    const budgets = this._budgets().filter((i) => i.budget_status.budget > 0.005);
    const total = budgets.reduce((a, i) => a + i.budget_status.budget, 0);
    const spent = budgets.reduce((a, i) => a + i.budget_status.spent, 0);
    const planned = budgets.reduce((a, i) => a + i.budget_status.planned_by_today, 0);
    const s0 = budgets[0]?.budget_status;
    const monthLabel = s0 ? (this._salaryItem() ? `${shortDay(s0.start)}–${shortDay(s0.end)}` : monthName(parseIso(s0.start).getMonth())) : "";
    const budgetTile = budgets.length
      ? `<button class="tile" data-action="view" data-view="dashboard" aria-label="${tr("Budgets ansehen", "Show budgets")}">
          <div class="label">${tr("Budgets", "Budgets")} ${monthLabel}</div>
          <div class="tile-value ${spent > total + 0.005 ? "neg" : ""}">${this._money(spent, false, "budgets")} <small>${tr("von", "of")} ${this._money(total)}</small></div>
          <div class="budget-bar thin ${spent > total + 0.005 ? "over" : spent > planned + 0.005 ? "ahead" : ""}"><span style="width:${total ? Math.min(100, (spent / total) * 100) : 0}%"></span><i style="left:${total ? Math.min(100, (planned / total) * 100) : 0}%"></i></div>
        </button>`
      : "";
    const balanceTile = known
      ? `<button class="tile" data-action="edit-balance" aria-label="${tr("Kontostand ändern", "Change balance")}">
          <div class="label">${account}</div>
          <div class="tile-value">${this._money(b.balance, false, "balance")}</div>
          <div class="sub">${tr("Stand", "As of")} ${shortDay(b.balance_date)} · <span class="link">${tr("ändern", "change")}</span></div>
        </button>`
      : "";
    return `${hero}${balanceTile || budgetTile ? `<div class="tiles">${balanceTile}${budgetTile}</div>` : ""}`;
  }

  _renderEntry(e, { confirm = false, special = null, withDate = false } = {}) {
    const owner = this._isHousehold() && e.owner_name ? `<span class="owner">${esc(e.owner_name)}</span>` : "";
    const status = e.status === "booked" ? `<span class="chip booked">${tr("gebucht", "booked")}</span>` : e.status === "skipped" ? `<span class="chip skipped">${tr("ausgefallen", "skipped")}</span>` : e.planned ? `<span class="chip planned">${tr("Termin", "scheduled")}</span>` : "";
    const dot = !e.budget && !e.status && !e.planned ? this._dot(e.certainty) : "";
    const meta = [confirm || withDate ? this._dateLabel(e.date) : "", special ? scheduleLabel(special) : "", e.category].filter(Boolean).map(esc).join(" · ");
    const amount = e.budget_total == null ? this._money(e.amount, true) : e.budget_total > 0 ? `${this._money(e.budget_spent)} ${tr("von", "of")} ${this._money(e.budget_total)}` : `${this._money(e.budget_spent)} ${tr("ausgegeben", "spent")}`;
    return `<div class="entry ${e.status === "skipped" ? "skipped-row" : ""}" data-action="${e.budget ? "edit-item" : "open-entry"}" data-item="${esc(e.item_id)}" data-due="${esc(e.due_date)}" data-amount="${Math.abs(e.amount)}" data-date="${esc(e.date)}" data-status="${esc(e.status ?? "")}" data-planned="${e.planned ? "1" : ""}">
      ${this._iconBox(e.icon, e.category)}
      <div class="entry-main">
        <div class="entry-name">${esc(e.name)}${special ? ` <span class="star" title="${tr("Sonderposten", "Special entry")}">★</span>` : ""}</div>
        <div class="entry-meta"><span class="meta-text">${dot}${meta}</span>${owner}${status}</div>
      </div>
      <div class="entry-amount ${e.amount < 0 ? "" : "pos"}">${amount}</div>
      ${confirm ? `<div class="entry-actions">
        <button class="round" data-action="quick-confirm" data-status="skipped" data-item="${esc(e.item_id)}" data-due="${esc(e.due_date)}" title="${tr("ausgefallen", "skipped")}" aria-label="${tr(`${esc(e.name)} ist ausgefallen`, `${esc(e.name)} was skipped`)}">${this._icon("mdi:close", 18)}</button>
        <button class="round ok" data-action="quick-confirm" data-status="booked" data-item="${esc(e.item_id)}" data-due="${esc(e.due_date)}" title="${tr("gebucht", "booked")}" aria-label="${tr(`${esc(e.name)} ist gebucht`, `${esc(e.name)} was booked`)}">${this._icon("mdi:check", 18)}</button>
      </div>` : ""}
    </div>`;
  }

  /** What the dots and the star in a list mean. */
  _renderLegend(withSpecial = true) {
    return `<div class="dot-legend">${["sicher", "wahrscheinlich", "unsicher"].map((c) => `<span>${this._dot(c)}${certaintyLabel(c)}</span>`).join("")}${withSpecial ? `<span><span class="star">★</span>${tr("Sonderposten", "Special entry")}</span>` : ""}</div>`;
  }

  _renderTimeline(switcher = "") {
    const limit = iso(addDays(today(), this._range));
    const allDays = (this._forecast?.days || []).filter((d) => d.date <= limit);
    const days = allDays.filter((d) => d.entries.length);
    const gaps = this._budgetGaps(allDays, days, this._forecast?.balance_date);
    const ranges = [7, 30, 90];
    const pending = this._pending.length
      ? `<div class="card">
          <div class="card-head">
            <h3>${tr("Zu bestätigen", "To confirm")}${this._help(tr("Diese Buchungen waren in den letzten drei Wochen fällig. ✓ heißt gebucht, ✕ ausgefallen. Bestätigen hilft der App, die Sicherheit besser einzuschätzen. Antippen öffnet die Buchung, z. B. für einen anderen Betrag.", "These bookings were due in the last three weeks. ✓ means booked, ✕ skipped. Confirming helps the app judge how certain bookings are. Tap one to open it, e.g. for a different amount."))}</h3>
            ${this._pending.length > 1 ? `<button class="link" data-action="confirm-all">${tr(`Alle ${this._pending.length} gebucht`, `All ${this._pending.length} booked`)}</button>` : ""}
          </div>
          ${this._pending.map((e) => this._renderEntry(e, { confirm: true, special: this._specialOf(e) })).join("")}
        </div>`
      : "";
    const list = days.length
      ? days
          .map(
            (d) => `<div class="day">
              <div class="day-head"><span>${this._dateLabel(d.date)}</span>${d.balance_likely !== null ? `<span class="day-balance ${d.balance_likely < 0 ? "neg" : ""}">${this._money(d.balance_likely)}</span>` : ""}</div>
              ${d.entries.map((e) => this._renderEntry(e, { special: this._specialOf(e) })).join("")}
              ${this._renderBudgetRow(gaps[d.date])}
            </div>`
          )
          .join("")
      : `<div class="empty">${tr("In diesem Zeitraum ist nichts fällig.", "Nothing is due in this period.")}${this._state.items.length ? "" : tr(" Tippe unten rechts auf „+“ und lege deine ersten Posten an.", " Tap “+” at the bottom right to add your first entries.")}</div>`;
    const deadlines = this._scopeItems()
      .filter((i) => i.contract_info && !i.contract_info.ended && i.contract_info.days_left <= 60)
      .sort((a, b) => a.contract_info.cancel_by.localeCompare(b.contract_info.cancel_by));
    const deadlineCard = deadlines.length
      ? `<div class="card">
          <h3>${tr("Kündigungsfristen", "Cancellation deadlines")}${this._help(tr("Verträge, die du in den nächsten 60 Tagen kündigen müsstest, wenn du sie loswerden willst.", "Contracts you would have to cancel within the next 60 days if you want to get rid of them."))}</h3>
          ${deadlines
            .map((i) => {
              const c = i.contract_info;
              return `<div class="entry" data-action="edit-item" data-item="${esc(i.id)}">
                ${this._iconBox(i.icon, i.category)}
                <div class="entry-main">
                  <div class="entry-name">${esc(i.name)}</div>
                  <div class="entry-meta">${tr("Vertragsende", "Contract ends")} ${shortDate(c.end)}${c.renews ? tr(", verlängert sich sonst", ", renews otherwise") : ""}</div>
                </div>
                <div class="deadline ${c.days_left <= 14 ? "urgent" : ""}">${tr("bis", "by")} ${shortDate(c.cancel_by)}<small>${c.days_left === 0 ? tr("heute", "today") : tr(`noch ${c.days_left} Tage`, `${c.days_left} days left`)}</small></div>
              </div>`;
            })
            .join("")}
        </div>`
      : "";
    const budgetMonthly = this._scopeItems()
      .filter((i) => i.schedule?.frequency === "budget" && i.direction === "expense" && (!i.end_date || i.end_date >= iso(today())))
      .reduce((a, i) => a + Number(i.current_amount ?? i.amount), 0);
    return `${pending}${deadlineCard}
      <div class="row-between list-head">
        ${switcher}
        <div class="segmented">${ranges.map((r) => `<button class="${r === this._range ? "active" : ""}" data-action="range" data-range="${r}">${r} ${tr("Tage", "days")}</button>`).join("")}</div>
      </div>
      <div class="card">
        <h3>${tr(`Die nächsten ${this._range} Tage`, `Next ${this._range} days`)}${this._help(tr("Rechts neben jedem Tag steht der erwartete Kontostand mit sicheren und wahrscheinlichen Posten. Unsichere Posten werden gezeigt, aber nicht eingerechnet.", "Next to each day is the expected balance with certain and likely entries. Uncertain entries are shown but not counted.") + (budgetMonthly ? tr(` Budgets (${this._moneyText(budgetMonthly)} pro Monat) haben keine festen Termine: Die App zieht jeden Tag ein Stück ab, was vom Budget noch übrig ist, verteilt auf die restlichen Tage. Die graue Zeile unter einem Tag zeigt, wie viel seit dem Tag davor abgezogen wurde.`, ` Budgets (${this._moneyText(budgetMonthly)} per month) have no fixed dates: the app takes a little off every day, what is left of the budget spread over the remaining days. The grey line under a day shows how much was taken off since the day before.`) : ""))}</h3>
        ${list}
        ${days.length ? this._renderLegend() : ""}
      </div>`;
  }

  _renderCalendar() {
    const month = this._month;
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const byDate = Object.fromEntries((this._calendar?.days || []).map((d) => [d.date, d]));
    const t = iso(today());
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(`<div class="cal-cell blank"></div>`);
    for (let day = 1; day <= daysInMonth; day++) {
      const key = iso(new Date(month.getFullYear(), month.getMonth(), day));
      const entries = (byDate[key]?.entries || []).filter((e) => e.status !== "skipped");
      const sum = entries.reduce((acc, e) => acc + e.amount, 0);
      cells.push(`<button class="cal-cell ${key === t ? "today" : ""} ${key === this._selectedDay ? "selected" : ""}" data-action="select-day" data-day="${key}">
        <span class="cal-day">${day}</span>
        <span class="cal-icons">${entries.slice(0, 4).map((e) => `<span class="cal-dot" style="--chip:${CERTAINTY[e.certainty]?.color}">${this._icon(e.icon, 16)}</span>`).join("")}${entries.length > 4 ? `<span class="more">+${entries.length - 4}</span>` : ""}</span>
        ${entries.length ? `<span class="cal-sum ${sum < 0 ? "neg" : "pos"}">${this._money(sum, true)}</span>` : ""}
      </button>`);
    }
    const selected = this._selectedDay && byDate[this._selectedDay];
    return `<div class="card">
      <div class="row-between">
        <button class="icon-button" data-action="month" data-delta="-1" aria-label="${tr("Vorheriger Monat", "Previous month")}">‹</button>
        <h3>${monthName(month.getMonth())} ${month.getFullYear()}</h3>
        <button class="icon-button" data-action="month" data-delta="1" aria-label="${tr("Nächster Monat", "Next month")}">›</button>
      </div>
      <div class="cal-grid">${[0, 1, 2, 3, 4, 5, 6].map((w) => `<div class="cal-head">${weekdayName(w)}</div>`).join("")}${cells.join("")}</div>
    </div>
    ${!selected ? this._renderMonthList() : ""}
    ${selected ? `<div class="card"><div class="row-between"><h3>${this._dateLabel(this._selectedDay)}</h3><button class="secondary small" data-action="select-day" data-day="">${tr("ganzer Monat", "whole month")}</button></div>
      ${selected.entries.length ? selected.entries.map((e) => this._renderEntry(e, { special: this._specialOf(e) })).join("") : `<div class="empty">${tr("Nichts fällig.", "Nothing due.")}</div>`}
      ${selected.balance_likely !== null ? `<p class="hint">${tr("Erwarteter Kontostand am Ende des Tages", "Expected balance at the end of the day")}: ${this._money(selected.balance_likely)} (${tr("vorsichtig", "cautious")}: ${this._money(selected.balance_sure)})</p>` : ""}
    </div>` : ""}`;
  }

  _renderMonthList() {
    const allDays = this._calendar?.days || [];
    const days = allDays.filter((d) => d.entries.some((e) => e.status !== "skipped"));
    const t = iso(today());
    const gaps = this._budgetGaps(allDays, days, this._calendar?.balance_date);
    return `<div class="card">
      <h3>${tr(`Alle Buchungen im ${monthName(this._month.getMonth())}`, `All bookings in ${monthName(this._month.getMonth())}`)}${this._help(tr("Tippe oben auf einen Tag, um nur diesen Tag zu sehen.", "Tap a day above to see only that day."))}</h3>
      ${days.length
        ? days
            .map(
              (d) => `<div class="day ${d.date < t ? "past" : ""}">
                <div class="day-head"><span>${this._dateLabel(d.date)}</span>${d.balance_likely !== null && d.date >= t ? `<span class="day-balance ${d.balance_likely < 0 ? "neg" : ""}">${this._money(d.balance_likely)}</span>` : ""}</div>
                ${d.entries.map((e) => this._renderEntry(e, { special: this._specialOf(e) })).join("")}
                ${d.date >= t ? this._renderBudgetRow(gaps[d.date]) : ""}
              </div>`
            )
            .join("")
        : `<div class="empty">${tr("In diesem Monat ist nichts fällig.", "Nothing is due this month.")}</div>`}
      ${days.length ? this._renderLegend() : ""}
    </div>`;
  }
}
