/* Haushaltsbuch panel – Einrichtungs-Assistent: salary, fixed costs, budgets and balance in a few steps.
 * Opens by itself while a user has no entries yet, and any time from „Mehr“.
 * Methods of the panel element, added to it in haushaltsbuch-panel.js. Plain ES module.
 */
import { LANG, tr, esc, iso, today, fmtDate, weekdayLong, WEEK_ORDINALS } from "./format.js";

const STEPS = 4;

// Fixed costs to tick off; amounts stay empty, the user knows them best.
const FIXED = [
  { de: "Miete", en: "Rent", icon: "mdi:home-city", cat: ["Wohnen", "Housing"], day: 1 },
  { de: "Strom", en: "Electricity", icon: "mdi:flash", cat: ["Strom", "Electricity"], day: 15 },
  { de: "Wasser", en: "Water", icon: "mdi:water", cat: ["Wasser", "Water"], day: 15 },
  { de: "Internet", en: "Internet", icon: "mdi:router-wireless", cat: ["Internet & Telefon", "Internet & Phone"], day: 5 },
  { de: "Handy", en: "Mobile phone", icon: "mdi:cellphone", cat: ["Internet & Telefon", "Internet & Phone"], day: 20 },
  { de: "Rundfunkbeitrag (GEZ)", icon: "mdi:radio-tower", cat: ["Rundfunk", "Rundfunk"], day: 15, interval: 3, amount: 55.08, only: "de" },
  { de: "Versicherungen", en: "Insurance", icon: "mdi:shield-check", cat: ["Versicherungen", "Insurance"], day: 1 },
  { de: "Kredit", en: "Loan", icon: "mdi:bank", cat: ["Kredite", "Loans"], day: 1 },
  { de: "Sparen", en: "Savings plan", icon: "mdi:piggy-bank", cat: ["Sparen", "Savings"], day: 1 },
  { de: "Fitnessstudio", en: "Gym", icon: "mdi:dumbbell", cat: ["Gesundheit & Pflege", "Health & Care"], day: 1 },
];

const BUDGETS = [
  { de: "Lebensmittel", en: "Groceries", icon: "mdi:cart", cat: ["Lebensmittel", "Groceries"] },
  { de: "Tanken", en: "Fuel", icon: "mdi:gas-station", cat: ["Auto", "Car"] },
  { de: "Essen gehen", en: "Eating out", icon: "mdi:silverware-fork-knife", cat: ["Freizeit", "Leisure"] },
  { de: "Drogerie", en: "Drugstore", icon: "mdi:lotion-outline", cat: ["Gesundheit & Pflege", "Health & Care"] },
  { de: "Ungeplantes", en: "Unplanned", icon: "mdi:shopping-outline", cat: ["Sonstiges", "Other"], pot: true },
];

const pick = (t) => ({ name: LANG === "de" ? t.de : t.en || t.de, icon: t.icon, category: LANG === "de" ? t.cat[0] : t.cat[1] });
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();

/**
 * Start date of a monthly entry on day `day`, and the dates before today it
 * already had. The day of the start date is what the entry keeps every month,
 * so a day after the 28th starts in a month that has it (e.g. the 31st), and
 * the dates in between count as already booked.
 */
function monthlyStart(day, interval = 1) {
  const t = today();
  let y = t.getFullYear();
  let m = t.getMonth();
  if (day <= 28) {
    const start = new Date(y, m, day) < t ? new Date(y, m + 1, day) : new Date(y, m, day);
    return { start: iso(start), past: [] };
  }
  while (daysIn(y, m) < day) {
    m -= 1;
    if (m < 0) [m, y] = [11, y - 1];
  }
  const past = [];
  for (let k = 0; ; k += interval) {
    const mm = m + k;
    const d = new Date(y, mm, Math.min(day, daysIn(y + Math.floor(mm / 12), ((mm % 12) + 12) % 12)));
    if (d >= t) break;
    past.push(iso(d));
  }
  return { start: iso(new Date(y, m, day)), past };
}

export class SetupWizard {
  /** A fresh wizard; `step` 0 is the welcome page. */
  _setupDialog(step = 0) {
    return {
      type: "setup",
      step,
      salary: { amount: "", mode: "last", day: 1, week: -1, weekday: 3, cycle: true },
      extra: { on: false, name: "", amount: "", day: 1 },
      fixed: FIXED.filter((t) => !t.only || t.only === LANG).map((t) => ({ ...pick(t), day: t.day, interval: t.interval || 1, amount: t.amount ?? "", on: false })),
      budgets: BUDGETS.map((t) => ({ ...pick(t), pot: Boolean(t.pot), amount: "", on: false })),
      balance: "",
    };
  }

  /** Opens the wizard by itself once, for a user who has nothing yet. */
  _maybeOpenSetup() {
    if (this._setupChecked || !this._state) return;
    this._setupChecked = true;
    const st = this._state.user.settings || {};
    if (this._scope === "me" && !this._dialog && !this._state.items.length && !st.setup_done && !this._demo) this._dialog = this._setupDialog();
  }

  /** Closing or skipping counts as „seen“: the wizard then only opens from „Mehr“. */
  _setupDone() {
    if (!(this._state.user.settings || {}).setup_done) this._saveSpecialSettings({ setup_done: true });
  }

  _renderSetup(d) {
    const bar = d.step >= 1 ? `<div class="setup-steps" aria-hidden="true">${Array.from({ length: STEPS }, (_, i) => `<i class="${i < Math.min(d.step, STEPS) ? "on" : ""}"></i>`).join("")}</div>` : "";
    const head = d.step >= 1
      ? `<div class="setup-head"><span>${d.step > STEPS ? tr("Fertig", "Done") : tr(`Schritt ${d.step} von ${STEPS}`, `Step ${d.step} of ${STEPS}`)}</span><button type="button" class="icon-button" data-action="setup-close" aria-label="${tr("Schließen", "Close")}">✕</button></div>${bar}`
      : "";
    const pages = [this._setupWelcome, this._setupSalary, this._setupFixed, this._setupBudgets, this._setupBalance, this._setupSummary];
    const back = d.step > 1 && d.step <= STEPS ? `<button type="button" class="secondary" data-action="setup-step" data-to="${d.step - 1}">‹ ${tr("Zurück", "Back")}</button>` : "<span></span>";
    const next = d.step === STEPS
      ? `<button type="submit" ${d.saving ? "disabled" : ""}>${tr("Speichern", "Save")}</button>`
      : d.step > STEPS
        ? `<button type="button" data-action="setup-finish">${tr("Zur Zeitleiste", "Go to the timeline")}</button>`
        : `<button type="submit">${tr("Weiter", "Next")} ›</button>`;
    return `<form data-form="setup" class="setup" novalidate>
      ${head}
      ${pages[d.step].call(this, d)}
      ${this._error ? `<div class="error">${esc(this._error)}</div>` : ""}
      ${d.step >= 1 ? `<div class="dialog-actions">${back}<div>${next}</div></div>` : ""}
    </form>`;
  }

  _setupWelcome() {
    const choice = (action, icon, color, title, text, main = false) => `<button type="button" class="setup-choice ${main ? "main" : ""}" data-action="${action}">
        <span class="entry-icon" style="--tint:var(--viz-${color})">${this._icon(icon, 22)}</span>
        <span><b>${title}</b><small>${text}</small></span>
      </button>`;
    return `<div class="setup-welcome">
        <div class="entry-icon setup-logo">${this._icon("mdi:wallet-outline", 34)}</div>
        <h2>${tr("Willkommen im Haushaltsbuch", "Welcome to your Household Budget")}</h2>
        <p class="hint">${tr("Sieh, was wann abgebucht wird und was bis zum nächsten Gehalt übrig bleibt. Wie möchtest du anfangen?", "See what is debited when, and what is left until your next payday. How would you like to start?")}</p>
      </div>
      ${choice("setup-start", "mdi:auto-fix", 1, tr("Einrichten", "Set up"), tr("Gehalt, feste Kosten und Budgets in 4 kurzen Schritten. Dauert etwa 3 Minuten.", "Salary, fixed costs and budgets in 4 short steps. Takes about 3 minutes."), true)}
      ${choice("demo-start", "mdi:flask-outline", 4, tr("Erst ausprobieren", "Try it first"), tr("Demo mit Beispieldaten. Deine eigenen Daten bleiben leer und unberührt.", "Demo with sample data. Your own data stay empty and untouched."))}
      ${choice("setup-import", "mdi:file-upload-outline", 3, tr("Kontoauszug importieren", "Import a bank statement"), tr("CSV oder CAMT deiner Bank. Wiederkehrende Abbuchungen werden vorgeschlagen.", "CSV or CAMT from your bank. Recurring payments are suggested."))}
      <div class="row-actions center"><button type="button" class="link" data-action="setup-skip">${tr("Überspringen, ich lege selbst an", "Skip, I'll add entries myself")}</button></div>`;
  }

  _setupDaySelect(name, value, extra = "") {
    const days = Array.from({ length: 31 }, (_, i) => i + 1);
    return `<select data-setup="${name}" ${extra} aria-label="${tr("Tag im Monat", "Day of month")}">${days.map((n) => `<option value="${n}" ${Number(value) === n ? "selected" : ""}>${tr(`am ${n}.`, `on the ${n}${n === 1 || n === 21 || n === 31 ? "st" : n === 2 || n === 22 ? "nd" : n === 3 || n === 23 ? "rd" : "th"}`)}</option>`).join("")}</select>`;
  }

  _setupSalary(d) {
    const s = d.salary;
    const mode = (m, label) => `<button type="button" class="${s.mode === m ? "active" : ""}" data-action="setup-mode" data-mode="${m}">${label}</button>`;
    const next = this._setupSalaryDates(s);
    return `<h2>${tr("Dein Gehalt", "Your salary")}</h2>
      <p class="hint">${tr("Damit weiß das Haushaltsbuch, wann dein Monat beginnt. Kein festes Gehalt? Lass den Betrag leer.", "So the Household Budget knows when your month starts. No fixed salary? Leave the amount empty.")}</p>
      <div class="grid">
        <label class="full">${tr("Netto pro Monat", "Net per month")}<input data-setup="salary.amount" ${this._amountAttrs()} value="${this._amountValue(s.amount)}"></label>
      </div>
      <div class="hint">${tr("Wann kommt es?", "When does it arrive?")}</div>
      <div class="segmented setup-seg">${mode("day", tr("Am …", "On …"))}${mode("last", tr("Letzter Werktag", "Last workday"))}${mode("weekday", tr("Wochentag", "Weekday"))}</div>
      <div class="grid">
        ${s.mode === "day" ? `<label class="full">${tr("Tag", "Day")}${this._setupDaySelect("salary.day", s.day)}</label>` : ""}
        ${s.mode === "weekday" ? `<label>${tr("Woche", "Week")}<select data-setup="salary.week">${WEEK_ORDINALS.map(([w, de, en]) => `<option value="${w}" ${Number(s.week) === w ? "selected" : ""}>${tr(de, en)}</option>`).join("")}</select></label>
          <label>${tr("Tag", "Day")}<select data-setup="salary.weekday">${[0, 1, 2, 3, 4].map((w) => `<option value="${w}" ${Number(s.weekday) === w ? "selected" : ""}>${weekdayLong(w)}</option>`).join("")}</select></label>` : ""}
      </div>
      ${s.mode === "last" ? `<p class="hint">${tr("Fällt das Monatsende auf ein Wochenende oder einen Feiertag, kommt das Gehalt am Werktag davor.", "If the month ends on a weekend or holiday, the salary arrives on the workday before.")}</p>` : ""}
      <label class="check option"><input type="checkbox" data-setup="salary.cycle" ${s.cycle ? "checked" : ""}><span>${tr("Mein Monat beginnt mit dem Gehalt", "My month starts with my salary")}<small>${tr("Monate laufen dann von Gehalt zu Gehalt, nicht vom 1. bis 31.", "Months then run from payday to payday, not from the 1st to the 31st.")}</small></span></label>
      <div class="card setup-note">${tr("Nächstes Gehalt", "Next payday")}: <b>${esc(next[0])}</b>${next[1] ? ` · ${tr("danach", "then")} ${esc(next[1])}` : ""}</div>
      <label class="check option"><input type="checkbox" data-setup="extra.on" ${d.extra.on ? "checked" : ""}><span>${tr("Weitere regelmäßige Einnahme hinzufügen", "Add another regular income")}<small>${tr("z.B. Kindergeld, Photovoltaik", "e.g. child benefit, solar feed-in")}</small></span></label>
      ${d.extra.on ? `<div class="grid">
        <label>${tr("Name", "Name")}<input data-setup="extra.name" maxlength="80" value="${esc(d.extra.name)}" placeholder="${tr("z.B. Kindergeld", "e.g. Child benefit")}"></label>
        <label>${tr("Betrag pro Monat", "Amount per month")}<input data-setup="extra.amount" ${this._amountAttrs()} value="${this._amountValue(d.extra.amount)}"></label>
        <label class="full">${tr("Tag", "Day")}${this._setupDaySelect("extra.day", d.extra.day)}</label>
      </div>` : ""}`;
  }

  /** The next two paydays as text, for the note under the salary settings. */
  _setupSalaryDates(s) {
    const t = today();
    const out = [];
    for (let k = 0; out.length < 2 && k < 4; k++) {
      const y = t.getFullYear();
      const m = t.getMonth() + k;
      let d;
      if (s.mode === "weekday") {
        const first = new Date(y, m, 1);
        const last = new Date(y, m + 1, 0);
        const wd = Number(s.weekday);
        const week = Number(s.week);
        if (week === -1) d = new Date(y, m, last.getDate() - ((last.getDay() + 6 - wd) % 7));
        else d = new Date(y, m, Math.min(last.getDate(), 1 + ((wd - ((first.getDay() + 6) % 7) + 7) % 7) + 7 * (week - 1)));
      } else {
        const day = s.mode === "last" ? 31 : Number(s.day);
        d = new Date(y, m, Math.min(day, daysIn(new Date(y, m, 1).getFullYear(), new Date(y, m, 1).getMonth())));
        // Weekend: the workday before (holidays are left out of this preview).
        while (d.getDay() === 0 || d.getDay() === 6) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
      }
      if (d >= t) out.push(fmtDate(iso(d), { weekday: "short", day: "numeric", month: "long" }));
    }
    return out;
  }

  _setupRow(list, i, row, withDay) {
    const amount = row.pot
      ? `<span class="setup-pot">${tr("Sammeltopf", "Catch-all")}</span>`
      : `<input data-setup="${list}.${i}.amount" ${this._amountAttrs()} value="${this._amountValue(row.amount)}" aria-label="${tr("Betrag", "Amount")} ${esc(row.name)}">`;
    const when = withDay
      ? row.interval === 3
        ? `<span class="setup-every">${tr("alle 3 Monate", "quarterly")}</span>`
        : this._setupDaySelect(`${list}.${i}.day`, row.day)
      : "";
    const name = row.custom
      ? `<input data-setup="${list}.${i}.name" maxlength="80" value="${esc(row.name)}" placeholder="${tr("Name", "Name")}" aria-label="${tr("Name", "Name")}">`
      : `<span>${esc(row.name)}</span>`;
    return `<div class="setup-row ${row.on ? "on" : ""}">
      <input type="checkbox" data-setup="${list}.${i}.on" ${row.on ? "checked" : ""} aria-label="${esc(row.name || tr("Eigener Posten", "Own entry"))}">
      ${this._iconBox(row.icon, row.category, 20)}
      <div class="setup-name">${name}${withDay ? `<div class="setup-when">${when}</div>` : ""}</div>
      <div class="setup-amount">${amount}</div>
    </div>`;
  }

  _setupFixed(d) {
    return `<h2>${tr("Feste Kosten", "Fixed costs")}</h2>
      <p class="hint">${tr("Hake an, was du hast, und trag Betrag und Tag ein. Alles lässt sich später ändern.", "Tick what you have and enter amount and day. Everything can be changed later.")}</p>
      <div class="setup-list">${d.fixed.map((row, i) => this._setupRow("fixed", i, row, true)).join("")}</div>
      <button type="button" class="link" data-action="setup-add">+ ${tr("Eigenen Posten hinzufügen", "Add your own entry")}</button>`;
  }

  _setupBudgets(d) {
    return `<h2>${tr("Budgets", "Budgets")}</h2>
      <p class="hint">${tr("Für alles, was kein fester Betrag ist. Was übrig bleibt, verfällt am Monatsende.", "For everything without a fixed amount. What is left expires at the end of the month.")}</p>
      <div class="setup-list">${d.budgets.map((row, i) => this._setupRow("budgets", i, row, false)).join("")}</div>
      <p class="hint">${tr("„Ungeplantes“ ist ein Sammeltopf ohne festen Betrag: Er zählt nur, was du einträgst.", "“Unplanned” is a catch-all without a fixed amount: it only counts what you enter.")}</p>`;
  }

  _setupBalance(d) {
    return `<h2>${tr("Kontostand", "Balance")}</h2>
      <p class="hint">${tr("Was ist heute auf deinem Konto? Damit rechnet das Haushaltsbuch aus, was bis zum Gehalt frei ist. Ohne Kontostand siehst du nur, was kommt und geht.", "How much is in your account today? This is how the Household Budget works out what is free until payday. Without it you only see what comes and goes.")}</p>
      <div class="grid"><label class="full">${tr(`Kontostand heute (${fmtDate(iso(today()))})`, `Balance today (${fmtDate(iso(today()))})`)}<input data-setup="balance" ${this._amountAttrs(true)} value="${this._amountValue(d.balance)}"></label></div>
      ${this._setupTotals(d)}`;
  }

  /** Income, fixed costs and budgets per month, from what the wizard holds. */
  _setupSums(d) {
    const num = (v) => {
      const n = this._parsedAmount(v, 0);
      return Number.isFinite(n) ? n : 0;
    };
    const income = num(d.salary.amount) + (d.extra.on ? num(d.extra.amount) : 0);
    const fixed = d.fixed.filter((r) => r.on);
    const budgets = d.budgets.filter((r) => r.on);
    return {
      income,
      fixed: fixed.reduce((s, r) => s + num(r.amount) / (r.interval || 1), 0),
      budgets: budgets.reduce((s, r) => s + (r.pot ? 0 : num(r.amount)), 0),
      fixedCount: fixed.length,
      budgetCount: budgets.length,
    };
  }

  _setupTotals(d) {
    const s = this._setupSums(d);
    const line = (label, value, cls = "") => `<div class="setup-sum ${cls}"><span>${label}</span><span>${this._money(value, value > 0)}</span></div>`;
    return `<div class="card setup-sums">
      ${line(tr("Einnahmen", "Income"), s.income)}
      ${line(tr(`Feste Kosten (${s.fixedCount})`, `Fixed costs (${s.fixedCount})`), -s.fixed)}
      ${line(tr(`Budgets (${s.budgetCount})`, `Budgets (${s.budgetCount})`), -s.budgets)}
      ${line(tr("Bleibt pro Monat übrig", "Left per month"), s.income - s.fixed - s.budgets, "total")}
    </div>`;
  }

  _setupSummary(d) {
    return `<h2>${tr("Das ist dein Monat", "This is your month")}</h2>
      <p class="hint">${tr(`${d.saved} Posten angelegt.`, `${d.saved} entries added.`)}${d.fixed.some((r) => r.on && r.interval === 3) ? tr(" Was alle 3 Monate kommt, zählt hier mit einem Drittel.", " Quarterly costs count with a third here.") : ""}</p>
      ${this._setupTotals(d)}
      <p class="hint">${tr("Tipp: Unter „Mehr“ → „Importieren“ kannst du später einen Kontoauszug einlesen. Dann wird abgeglichen, ob deine Beträge stimmen.", "Tip: under “More” → “Import” you can read in a bank statement later. It then checks whether your amounts are right.")}</p>`;
  }

  /** Typing or ticking in the wizard: keep the value, redraw only where the page changes. */
  _setupInput(el, changed) {
    const d = this._dialog;
    if (d?.type !== "setup") return;
    const path = el.dataset.setup.split(".");
    const value = el.type === "checkbox" ? el.checked : el.value;
    if (path.length === 1) d[path[0]] = value;
    else if (path.length === 2) d[path[0]][path[1]] = value;
    else {
      const row = d[path[0]][Number(path[1])];
      row[path[2]] = value;
      // An amount ticks its row, an emptied one unticks it.
      if (path[2] === "amount") {
        row.on = String(value).trim() !== "";
        const box = el.closest(".setup-row")?.querySelector('input[type="checkbox"]');
        if (box) box.checked = row.on;
        el.closest(".setup-row")?.classList.toggle("on", row.on);
      }
      if (path[2] === "on") el.closest(".setup-row")?.classList.toggle("on", value);
    }
    const redraw = changed && (el.dataset.setup === "extra.on" || el.dataset.setup.startsWith("salary.") && el.tagName === "SELECT");
    if (redraw) this._setupRedraw();
  }

  _setupRedraw() {
    const dialog = this.shadowRoot.querySelector(".dialog");
    const scroll = dialog?.scrollTop || 0;
    this._render();
    const again = this.shadowRoot.querySelector(".dialog");
    if (again) again.scrollTop = scroll;
  }

  _setupClick(action, target) {
    if (action === "setup-open") {
      this._error = null;
      this._dialog = this._setupDialog(this._state.items.length ? 1 : 0);
      this._render();
      return;
    }
    const d = this._dialog;
    if (d?.type !== "setup") return;
    this._error = null;
    if (action === "setup-start") d.step = 1;
    else if (action === "setup-step") d.step = Number(target.dataset.to);
    else if (action === "setup-mode") d.salary.mode = target.dataset.mode;
    else if (action === "setup-add") d.fixed.push({ name: "", icon: "mdi:receipt-text-outline", category: tr("Sonstiges", "Other"), day: 1, interval: 1, amount: "", on: false, custom: true });
    else if (action === "setup-skip" || action === "setup-close" || action === "setup-finish" || action === "setup-import") {
      this._dialog = null;
      this._setupDone();
      if (action === "setup-import") this.shadowRoot.querySelector('input[data-change="import-file"]')?.click();
      if (action === "setup-finish") {
        this._view = "timeline";
        this._reload();
      } else this._render();
      return;
    }
    this._setupRedraw();
  }

  /** „Weiter“: check the page, then the next one; the last page saves everything. */
  _setupNext() {
    const d = this._dialog;
    if (d?.type !== "setup") return;
    const bad = (rows) => rows.find((r) => r.on && !r.pot && !(this._parsedAmount(r.amount, 0) > 0));
    this._error = null;
    if (d.step === 1) {
      const amount = this._parsedAmount(d.salary.amount, null);
      if (d.salary.amount !== "" && !(amount > 0)) this._error = tr("Bitte einen Betrag wie 2.700 eintragen.", "Please enter an amount such as 2,700.");
      else if (d.extra.on && (!d.extra.name.trim() || !(this._parsedAmount(d.extra.amount, 0) > 0))) this._error = tr("Bei der weiteren Einnahme fehlen Name oder Betrag.", "The other income needs a name and an amount.");
    } else if (d.step === 2 || d.step === 3) {
      const rows = d.step === 2 ? d.fixed : d.budgets;
      const missing = bad(rows);
      if (missing) this._error = tr(`Bei „${missing.name || "eigener Posten"}“ fehlt der Betrag.`, `“${missing.name || "own entry"}” needs an amount.`);
      else if (rows.some((r) => r.on && r.custom && !r.name.trim())) this._error = tr("Ein eigener Posten braucht einen Namen.", "Your own entry needs a name.");
    } else if (d.step === 4) {
      if (d.balance !== "" && !Number.isFinite(this._parsedAmount(d.balance, NaN))) this._error = tr("Bitte einen Kontostand wie 1.240,50 eintragen.", "Please enter a balance such as 1,240.50.");
      if (!this._error) {
        this._setupSave();
        return;
      }
    }
    if (!this._error) d.step += 1;
    this._setupRedraw();
  }

  /** The entries the wizard creates, ready for the import command. */
  _setupItems(d) {
    const amountOf = (v) => this._parsedAmount(v, 0);
    const monthly = (row, extra) => {
      const { start, past } = monthlyStart(Number(row.day) || 1, row.interval || 1);
      return {
        name: row.name.trim(), direction: "expense", amount: amountOf(row.amount), category: row.category, icon: row.icon,
        start_date: start, schedule: { frequency: "monthly", interval: row.interval || 1 }, certainty: "sicher",
        confirmations: past.map((day) => ({ due_date: day, status: "booked" })),
        note: tr("Mit dem Einrichtungs-Assistenten angelegt", "Added with the setup wizard"),
        ...extra,
      };
    };
    const items = [];
    if (d.extra.on) items.push(monthly({ ...d.extra, icon: "mdi:cash-plus", category: tr("Einnahmen", "Income") }, { direction: "income" }));
    for (const row of d.fixed.filter((r) => r.on)) items.push(monthly(row, {}));
    for (const row of d.budgets.filter((r) => r.on)) {
      items.push({
        name: row.name, direction: "expense", amount: row.pot ? 0 : amountOf(row.amount), category: row.category, icon: row.icon,
        start_date: iso(today()), schedule: { frequency: "budget", interval: 1 },
        note: tr("Mit dem Einrichtungs-Assistenten angelegt", "Added with the setup wizard"),
      });
    }
    return items;
  }

  _setupSalaryItem(d) {
    const s = d.salary;
    const amount = this._parsedAmount(s.amount, 0);
    if (!(amount > 0)) return null;
    const base = {
      name: tr("Gehalt", "Salary"), direction: "income", amount, category: tr("Gehalt", "Salary"), icon: "mdi:briefcase",
      certainty: "sicher", weekend_shift: "previous", note: tr("Mit dem Einrichtungs-Assistenten angelegt", "Added with the setup wizard"),
    };
    if (s.mode === "weekday") return { ...base, start_date: iso(today()), schedule: { frequency: "monthly", interval: 1, weekday: Number(s.weekday), week: Number(s.week) } };
    const { start, past } = monthlyStart(s.mode === "last" ? 31 : Number(s.day));
    return { ...base, start_date: start, schedule: { frequency: "monthly", interval: 1 }, confirmations: past.map((day) => ({ due_date: day, status: "booked" })) };
  }

  _setupSave() {
    const d = this._dialog;
    d.saving = true;
    this._setupRedraw();
    const run = async () => {
      const salary = this._setupSalaryItem(d);
      const items = this._setupItems(d);
      const st = { special_min_months: 2, special_min_amount: 0, ...(this._state.user.settings || {}), setup_done: true };
      if (salary) {
        const { confirmations = [], ...plain } = salary;
        const saved = await this._ws("item/save", { item: plain });
        for (const c of confirmations) await this._ws("confirm", { item_id: saved.id, due_date: c.due_date, status: "booked" });
        if (d.salary.cycle) st.salary_item_id = saved.id;
      }
      if (items.length) await this._ws("import", { data: { format: "haushaltsbuch", items }, replace: false });
      if (d.balance !== "") await this._ws("balance", { scope: "me", balance: this._parsedAmount(d.balance, 0), balance_date: iso(today()) });
      await this._ws("settings", { settings: st });
      return (salary ? 1 : 0) + items.length;
    };
    run()
      .then(async (count) => {
        d.saving = false;
        d.saved = count;
        d.step = STEPS + 1;
        this._state = await this._ws("state");
        this._render();
      })
      .catch((err) => {
        d.saving = false;
        this._error = this._errorText(err);
        this._render();
      });
  }
}

export { monthlyStart };
