/* Haushaltsbuch sidebar panel for Home Assistant.
 * Plain web component without build step. Talks to the integration through
 * the WebSocket commands "haushaltsbuch/*" as the logged-in user.
 *
 * Files (plain ES modules, loaded by the browser as they are):
 *   haushaltsbuch-panel.js  the panel element: state, loading, tabs, shared helpers
 *   view-timeline.js        tab Zeitleiste (list and calendar), main figure on top
 *   view-items.js           tab Posten, and the months part of Übersicht
 *   view-dashboard.js       tab Übersicht („Kurz gesagt“, budgets, figures)
 *   view-stats.js           tab Statistik
 *   view-households.js      tab Mehr (data export/import, households, backups)
 *   view-rules.js           Kategorie-Regeln (under „Mehr“)
 *   rules.js                matching of category rules (no panel, also used by the import)
 *   budgets.js              budgets with spendings
 *   dialog-item.js          entry form and related dialogs
 *   dialog-import.js        export/import and bank file dialogs
 *   dialog-setup.js         Einrichtungs-Assistent (first start and „Mehr“)
 *   events.js               click, change and submit handlers
 *   format.js               language, numbers, dates
 *   bank-import.js          bank files and matching (Outbank reader unchanged, see tests/panel)
 *   schedule.js             schedule presets and regular vs. special items
 *   icons.js                icon search
 *   styles.js               CSS
 *
 * The view, dialog and event files hold classes whose methods are added to the
 * panel element at the end of this file; inside them `this` is the panel.
 */

import { LANG, tr, setLanguage, monthName, weekdayName, SUGGEST_FIELDS, INCOGNITO_KEY, DEMO_KEY, CERTAINTY, esc, parseAmount, iso, parseIso, addDays, today, setDateLocale } from "./format.js";
import { isRegular, intervalMonths } from "./schedule.js";
import { STYLES } from "./styles.js";
import { StatsView } from "./view-stats.js";
import { TimelineView } from "./view-timeline.js";
import { Budgets } from "./budgets.js";
import { ItemsView } from "./view-items.js";
import { DashboardView } from "./view-dashboard.js";
import { HouseholdsView } from "./view-households.js";
import { ItemDialog } from "./dialog-item.js";
import { ImportDialog } from "./dialog-import.js";
import { SetupWizard } from "./dialog-setup.js";
import { RulesView } from "./view-rules.js";
import { Events } from "./events.js";

class HaushaltsbuchPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._state = null;
    this._scope = "me";
    this._view = "timeline";
    this._range = 30;
    this._month = today();
    this._month.setDate(1);
    this._selectedDay = null;
    this._forecast = null;
    this._calendar = null;
    this._summary = null;
    this._pending = [];
    this._dialog = null;
    this._error = null;
    this._loaded = false;
    try {
      this._incognito = localStorage.getItem(INCOGNITO_KEY) === "1";
    } catch (err) {
      this._incognito = false;
    }
    // A running demo survives reloading the page (in this browser tab only).
    try {
      this._demo = sessionStorage.getItem(DEMO_KEY) === "1";
    } catch (err) {
      this._demo = false;
    }
    this.shadowRoot.addEventListener("click", (ev) => this._onClick(ev));
    this.shadowRoot.addEventListener("mouseover", (ev) => {
      const help = ev.target.closest?.(".help");
      if (help && help !== this._helpFor) {
        this._showHelp(help);
        this._helpByHover = true;
      }
    });
    this.shadowRoot.addEventListener("mouseout", (ev) => {
      // Only a text opened by hovering closes when the mouse leaves; a tapped one stays.
      if (this._helpByHover && ev.target.closest?.(".help") && !ev.relatedTarget?.closest?.(".help")) this._hideHelp();
    });
    window.addEventListener("scroll", () => this._hideHelp(), { passive: true, capture: true });
    window.addEventListener("resize", () => {
      if (this._view !== "dashboard" || !this.isConnected) return;
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => this._render(), 200);
    });
    this.shadowRoot.addEventListener("change", (ev) => this._onChange(ev));
    this.shadowRoot.addEventListener("submit", (ev) => this._onSubmit(ev));
    this.shadowRoot.addEventListener("input", (ev) => {
      if (ev.target.dataset?.setup) {
        this._setupInput(ev.target, false);
        return;
      }
      if (ev.target.closest?.('form[data-form="rule"]')) this._ruleInput(ev.target);
      if (ev.target.name === "item-search") {
        this._search = ev.target.value;
        this._applySearch();
        return;
      }
      if (!SUGGEST_FIELDS.has(ev.target.name)) return;
      if (ev.target.name === "icon") {
        const preview = ev.target.closest("label")?.querySelector(".icon-preview");
        if (preview) preview.innerHTML = this._icon(ev.target.value.trim(), 20);
      }
      this._suggest(ev.target);
    });
    this.shadowRoot.addEventListener("focusin", (ev) => {
      if (SUGGEST_FIELDS.has(ev.target.name)) this._suggest(ev.target);
    });
    this.shadowRoot.addEventListener("focusout", (ev) => {
      if (!SUGGEST_FIELDS.has(ev.target.name)) return;
      const box = ev.target.closest(".suggest-field")?.querySelector(".suggest");
      if (box && !box.contains(ev.relatedTarget)) setTimeout(() => (box.hidden = true), 250);
    });
    this.shadowRoot.addEventListener("keydown", (ev) => {
      if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches?.('[role="button"][data-action]')) {
        ev.preventDefault();
        ev.target.click();
        return;
      }
      if (!SUGGEST_FIELDS.has(ev.target.name)) return;
      const box = ev.target.closest(".suggest-field")?.querySelector(".suggest");
      if (!box || box.hidden) return;
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        box.hidden = true;
      } else if (ev.key === "Enter" && ev.target.name === "icon") {
        // Icons: Enter takes the best match. Categories: Enter keeps the typed text.
        const first = box.querySelector("[data-value]");
        if (first) {
          ev.preventDefault();
          this._pickSuggestion(ev.target, first.dataset.value);
        }
      } else if (ev.key === "Enter") {
        box.hidden = true;
      }
    });
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    const language = hass?.locale?.language || hass?.language || "de";
    setLanguage(language);
    setDateLocale(LANG === "de" ? "de-DE" : language);
    if (first) this._reload();
    else this._updateMenuButton();
  }

  get hass() {
    return this._hass;
  }

  set narrow(value) {
    this._narrow = value;
    this._updateMenuButton();
  }

  set panel(value) {
    this._panel = value;
  }

  // ------------------------------------------------------------------ data

  /** WebSocket call; in the demo every call goes to the sample data (see demo.py). */
  _ws(type, payload = {}) {
    const demo = this._demo && !type.startsWith("demo/") ? { demo: true } : {};
    return this._hass.callWS({ type: `haushaltsbuch/${type}`, ...payload, ...demo });
  }

  /** Start the demo: sample data in memory on the server, the real data stay as they are. */
  async _startDemo() {
    try {
      await this._ws("demo/start", { language: LANG });
      this._setDemo(true);
      await this._reload();
    } catch (err) {
      this._error = this._errorText(err);
      this._render();
    }
  }

  /** End the demo; `then` = "setup" opens the setup wizard right after. */
  async _stopDemo(then = null) {
    this._dialog = null;
    this._ws("demo/stop").catch(() => {});
    this._setDemo(false);
    await this._reload();
    if (then === "setup") {
      this._dialog = this._setupDialog(1);
      this._render();
    }
  }

  _setDemo(on) {
    this._demo = on;
    try {
      if (on) sessionStorage.setItem(DEMO_KEY, "1");
      else sessionStorage.removeItem(DEMO_KEY);
    } catch (err) {
      // Storage blocked: the demo still runs until the page is reloaded.
    }
    this._scope = "me";
    this._view = "timeline";
    this._dialog = null;
    this._selectedDay = null;
    this._counted = null;
    this._setupChecked = !on ? false : true;
  }

  async _reload() {
    try {
      this._state = await this._ws("state");
      if (this._scope !== "me" && !this._state.households.some((h) => h.id === this._scope)) this._scope = "me";
      this._maybeOpenSetup();
      await this._loadView();
      this._error = null;
    } catch (err) {
      this._error = this._errorText(err);
    }
    this._loaded = true;
    this._render();
  }

  async _loadView() {
    const scope = this._scope;
    const t = today();
    if (this._view === "timeline") {
      // At least 40 days, so the main figure on top always reaches the next payday.
      const [ahead, past] = await Promise.all([
        this._ws("forecast", { scope, start: iso(t), end: iso(addDays(t, Math.max(this._range, 40))) }),
        this._ws("forecast", { scope, start: iso(addDays(t, -21)), end: iso(addDays(t, -1)) }),
      ]);
      this._forecast = ahead;
      this._hero = ahead;
      this._pending = past.days.flatMap((d) => d.entries).filter((e) => e.status === null);
    } else if (this._view === "calendar") {
      const first = new Date(this._month.getFullYear(), this._month.getMonth(), 1);
      const last = new Date(this._month.getFullYear(), this._month.getMonth() + 1, 0);
      [this._calendar, this._hero] = await Promise.all([
        this._ws("forecast", { scope, start: iso(first), end: iso(last) }),
        this._ws("forecast", { scope, start: iso(t), end: iso(addDays(t, 40)) }),
      ]);
    } else if (this._view === "months") {
      this._summary = await this._ws("summary", { scope, months: 12 });
    } else if (this._view === "households" && this._state.user.is_admin && !this._demo) {
      this._backups = await this._ws("backup/list");
    } else if (this._view === "stats" || this._view === "rules") {
      const [ledger, history] = await Promise.all([this._ws("ledger/rows"), this._ws("bank/history")]);
      this._ledger = ledger;
      this._bankHistory = history;
    } else if (this._view === "dashboard") {
      const [trend, summary] = await Promise.all([
        this._ws("forecast", { scope, start: iso(t), end: iso(addDays(t, 90)) }),
        this._ws("summary", { scope, months: 12 }),
      ]);
      this._trend = trend;
      this._summary = summary;
      this._hero = trend;
    }
  }

  async _run(action) {
    try {
      await action();
      this._dialog = null;
      await this._reload();
    } catch (err) {
      this._error = this._errorText(err);
      this._render();
    }
  }

  /** Readable error text in the panel language. */
  _errorText(err) {
    const detail = err?.message || String(err);
    if (err?.code === "unauthorized") return tr(`Kein Zugriff: ${detail}`, `Access denied: ${detail}`);
    if (err?.code === "invalid_format") return tr(`Ungültiger Wert: ${detail}`, `Invalid value: ${detail}`);
    if (err?.code === "not_loaded") return tr("Haushaltsbuch ist nicht geladen.", "Household Budget is not loaded.");
    return detail;
  }

  // -------------------------------------------------------------- formatting

  /** Locale for numbers, following the number format in the user's HA profile. */
  _numberLocale() {
    const loc = this._hass?.locale || {};
    switch (loc.number_format) {
      case "comma_decimal":
      case "none":
        return "en-US";
      case "decimal_comma":
        return "de-DE";
      case "space_comma":
        return "fr-FR";
      case "system":
        return navigator.language || "de-DE";
      default:
        return loc.language || this._hass?.language || navigator.language || "de-DE";
    }
  }

  _decimalSeparator() {
    try {
      return new Intl.NumberFormat(this._numberLocale()).formatToParts(1.5).find((p) => p.type === "decimal")?.value || ",";
    } catch (err) {
      return ",";
    }
  }

  /** Value for an amount input field, written with the user's decimal separator. */
  _amountValue(value) {
    if (value === null || value === undefined || value === "") return "";
    const n = parseAmount(value, ".");
    if (!Number.isFinite(n)) return esc(value);
    const rounded = Math.round(n * 100) / 100;
    return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)).replace(".", this._decimalSeparator());
  }

  /** Number from an amount field; empty or invalid input gives `empty`. */
  _parsedAmount(value, empty = "") {
    const n = parseAmount(value, this._decimalSeparator());
    return Number.isFinite(n) ? n : empty;
  }

  /** Attributes for a text field that takes an amount. */
  _amountAttrs(allowNegative = false) {
    const example = `12${this._decimalSeparator()}99`;
    return `type="text" inputmode="decimal" autocomplete="off" data-amount pattern="${allowNegative ? "-?" : ""}[0-9][0-9., ]*" title="${tr("Betrag, z.B.", "Amount, e.g.")} ${example}" placeholder="0${this._decimalSeparator()}00"`;
  }

  /** Amount as plain text (for help texts and labels, no markup). */
  _moneyText(value) {
    const currency = this._state?.currency || "EUR";
    return new Intl.NumberFormat(this._numberLocale(), { style: "currency", currency }).format(value);
  }

  _moneyPlain(value) {
    const currency = this._state?.currency || "EUR";
    return `<span class="money">${new Intl.NumberFormat(this._numberLocale(), { style: "currency", currency }).format(value)}</span>`;
  }

  _moneyString(value, signed = false) {
    const currency = this._state?.currency || "EUR";
    const text = new Intl.NumberFormat(this._numberLocale(), { style: "currency", currency }).format(Math.abs(value));
    const sign = value < 0 ? "−" : signed ? "+" : "";
    return sign + text;
  }

  /**
   * Amount with markup. With `countKey` the number counts up from 0 the first
   * time it appears after the panel was opened (see _countUp).
   */
  _money(value, signed = false, countKey = "") {
    const count = countKey ? ` data-count="${esc(countKey)}" data-value="${value}"${signed ? " data-signed" : ""}` : "";
    return `<span class="money"${count}>${this._moneyString(value, signed)}</span>`;
  }

  /**
   * Main figures count up from 0 once per opening of the panel, like a
   * counter. Each figure only once, so reloads and clicks do not replay it.
   * Off when the system asks for reduced motion.
   */
  _countUp() {
    const els = [...this.shadowRoot.querySelectorAll("[data-count]")];
    if (!els.length) return;
    this._counted = this._counted || new Set();
    const fresh = els.filter((el) => !this._counted.has(el.dataset.count));
    fresh.forEach((el) => this._counted.add(el.dataset.count));
    let reduce = false;
    try {
      reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    } catch (err) {
      reduce = false;
    }
    if (reduce || !fresh.length) return;
    const duration = 900;
    const start = performance.now();
    const targets = fresh.map((el) => ({ el, value: Number(el.dataset.value) || 0, signed: "signed" in el.dataset }));
    const frame = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      for (const { el, value, signed } of targets) {
        if (!el.isConnected) continue;
        el.textContent = this._moneyString(t >= 1 ? value : value * eased, signed);
      }
      if (t < 1 && targets.some((x) => x.el.isConnected)) requestAnimationFrame(frame);
    };
    targets.forEach(({ el, signed }) => (el.textContent = this._moneyString(0, signed)));
    requestAnimationFrame(frame);
  }

  _dateLabel(isoDate) {
    const d = parseIso(isoDate);
    const diff = Math.round((d - today()) / 86400000);
    const wd = weekdayName((d.getDay() + 6) % 7);
    const base = LANG === "de" ? `${wd}, ${d.getDate()}. ${monthName(d.getMonth())}` : `${wd}, ${monthName(d.getMonth())} ${d.getDate()}`;
    if (diff === 0) return `${tr("Heute", "Today")} · ${base}`;
    if (diff === 1) return `${tr("Morgen", "Tomorrow")} · ${base}`;
    return base;
  }

  _icon(icon, size = 24) {
    if (!icon) return `<span class="icon-fallback" style="--size:${size}px"></span>`;
    if (icon.startsWith("mdi:") || icon.includes(":")) return `<ha-icon icon="${esc(icon)}" style="--mdc-icon-size:${size}px"></ha-icon>`;
    return `<span class="emoji" style="font-size:${size - 4}px">${esc(icon)}</span>`;
  }

  _chip(certainty) {
    const c = CERTAINTY[certainty] || CERTAINTY.unsicher;
    return `<span class="chip" style="--chip:${c.color}">${c[LANG]}</span>`;
  }

  /** Small coloured dot for how certain a booking is; the legend under the list explains it. */
  _dot(certainty) {
    const c = CERTAINTY[certainty] || CERTAINTY.unsicher;
    return `<span class="dot" style="--chip:${c.color}" title="${c[LANG]}" aria-label="${c[LANG]}" role="img"></span>`;
  }

  /** Colour of a category: the same category always gets the same of the six chart colours. */
  _catColor(category) {
    let h = 0;
    for (const ch of String(category || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return `var(--viz-${(h % 6) + 1})`;
  }

  /** Icon in a rounded square tinted with the colour of its category. */
  _iconBox(icon, category, size = 22) {
    return `<div class="entry-icon" style="--tint:${this._catColor(category)}">${this._icon(icon, size)}</div>`;
  }

  _templates() {
    return (LANG === "de" ? this._state.templates : this._state.templates_en) || this._state.templates || [];
  }

  _isHousehold() {
    return this._scope !== "me";
  }

  _applySearch() {
    const q = (this._search || "").trim().toLowerCase();
    for (const group of this.shadowRoot.querySelectorAll(".item-group")) {
      let visible = 0;
      for (const row of group.querySelectorAll(".entry")) {
        const hit = !q || row.dataset.search.includes(q);
        row.hidden = !hit;
        if (hit) visible++;
      }
      group.hidden = visible === 0;
    }
  }

  // Item object when the booking belongs to a special (not monthly) item, else null.
  _specialOf(e) {
    const item = this._state.items.find((i) => i.id === e.item_id);
    return this._isSpecial(item, e.amount) ? item : null;
  }

  // Whether a booking counts as special under the user's settings.
  _isSpecial(item, amount) {
    if (!item || isRegular(item)) return false;
    const st = this._state.user.settings || {};
    const minMonths = st.special_min_months ?? 2;
    const minAmount = st.special_min_amount ?? 0;
    const months = intervalMonths(item);
    if (minMonths >= 999 ? months !== Infinity : months < minMonths) return false;
    return Math.abs(amount ?? item.current_amount ?? item.amount) >= minAmount;
  }

  // The income the user's months start with (payday to payday), if it is in view.
  _salaryItem() {
    const id = this._state.user.settings?.salary_item_id;
    return id ? this._scopeItems().find((i) => i.id === id) || null : null;
  }

  _scopeItems() {
    return this._state.items.filter((i) => (this._isHousehold() ? i.household_id === this._scope : i.owner === this._state.user.id));
  }

  _scopeBalance() {
    if (!this._state) return {};
    if (this._scope === "me") return this._state.user;
    return this._state.households.find((h) => h.id === this._scope) || {};
  }

  // ---------------------------------------------------------------- render

  _render() {
    const s = this._state;
    this._helpTip = null;
    this._helpFor = null;
    this.classList.toggle("incognito", !!this._incognito);
    this.classList.toggle("dark", !!this._hass?.themes?.darkMode);
    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <div class="toolbar">
        <ha-menu-button></ha-menu-button>
        <div class="title">${tr("Haushaltsbuch", `<span class="title-long">Household Budget</span><span class="title-short">Budget</span>`)}</div>
        ${s ? `<button class="incognito-toggle ${this._incognito ? "on" : ""}" data-action="incognito" title="${this._incognito ? tr("Beträge wieder zeigen", "Show amounts again") : tr("Inkognito: Beträge verbergen", "Incognito: hide amounts")}" aria-pressed="${this._incognito}">${this._icon(this._incognito ? "mdi:eye-off" : "mdi:eye", 22)}</button>` : ""}
        ${s ? this._renderScopeSelect() : ""}
      </div>
      ${s && this._demo ? `<div class="demo-band" role="status">${this._icon("mdi:flask-outline", 18)}<span><b>Demo</b> · ${tr("Beispieldaten", "sample data")}<span class="demo-more">${tr(", deine eigenen Daten bleiben unberührt", ", your own data stay untouched")}</span></span><button data-action="demo-exit">${tr("Beenden", "End")}</button></div>` : ""}
      ${s ? this._renderTabs() : ""}
      <div class="content">
        ${this._error ? `<div class="error">${esc(this._error)}</div>` : ""}
        ${!this._loaded ? `<div class="empty">${tr("Lade …", "Loading …")}</div>` : s ? this._renderView() : ""}
      </div>
      ${s && this._loaded ? this._renderFab() : ""}
      ${this._toast ? `<div class="toast" role="status"><span>${this._toast.text}</span>${this._toast.undo ? `<button class="link" data-action="toast-undo">${tr("Rückgängig", "Undo")}</button>` : ""}<button class="icon-button small-x" data-action="toast-close" aria-label="${tr("Schließen", "Close")}">✕</button></div>` : ""}
      <input type="file" accept=".json,.csv,.txt,.xml,.zip,application/json,text/csv,application/xml,text/xml,application/zip" data-change="import-file" multiple hidden>
      ${this._dialog ? this._renderDialog() : ""}
    `;
    this._updateMenuButton();
    if (this._search && this._view === "items") this._applySearch();
    this._countUp();
  }

  _updateMenuButton() {
    const button = this.shadowRoot.querySelector("ha-menu-button");
    if (button) {
      button.hass = this._hass;
      button.narrow = this._narrow;
    }
  }

  _renderScopeSelect() {
    if (this._demo) return `<span class="scope demo-scope">Demo</span>`;
    const options = [{ id: "me", name: tr("Meine Posten", "My entries") }, ...this._state.households.map((h) => ({ id: h.id, name: `${tr("Haushalt", "Household")}: ${h.name}` }))];
    return `<select class="scope" data-change="scope" aria-label="${tr("Ansicht", "View")}">
      ${options.map((o) => `<option value="${esc(o.id)}" ${o.id === this._scope ? "selected" : ""}>${esc(o.name)}</option>`).join("")}
    </select>`;
  }

  // Four tabs and „Mehr“. Kalender lives in Zeitleiste, Monate in Übersicht (switch on top of the page).
  _renderTabs() {
    const tabs = [
      ["timeline", tr("Zeitleiste", "Timeline"), "mdi:timeline-clock-outline", ["timeline", "calendar"]],
      ["items", tr("Posten", "Entries"), "mdi:format-list-bulleted", ["items"]],
      ["dashboard", tr("Übersicht", "Overview"), "mdi:view-dashboard-outline", ["dashboard", "months"]],
      ["stats", tr("Statistik", "Statistics"), "mdi:chart-box-outline", ["stats"]],
      ["households", tr("Mehr", "More"), "mdi:dots-horizontal", ["households", "rules"]],
    ];
    return `<nav class="tabs">${tabs
      .map(([key, label, icon, views]) => `<button class="tab ${views.includes(this._view) ? "active" : ""}" data-action="view" data-view="${key}" ${views.includes(this._view) ? 'aria-current="page"' : ""}>${this._icon(icon, 22)}<span>${label}</span></button>`)
      .join("")}</nav>`;
  }

  /** Switch between two views of one tab, e.g. Liste / Kalender. */
  _renderSwitch(options) {
    return `<div class="segmented switch" role="tablist">${options
      .map(([view, label]) => `<button class="${this._view === view ? "active" : ""}" data-action="view" data-view="${view}" role="tab" aria-selected="${this._view === view}">${label}</button>`)
      .join("")}</div>`;
  }

  _renderView() {
    const timelineSwitch = () => this._renderSwitch([["timeline", tr("Liste", "List")], ["calendar", tr("Kalender", "Calendar")]]);
    const overviewSwitch = () => this._renderSwitch([["dashboard", tr("Überblick", "Summary")], ["months", tr("Monate", "Months")]]);
    switch (this._view) {
      case "calendar":
        return this._renderBalanceCard() + timelineSwitch() + this._renderCalendar();
      case "items":
        return this._renderItems();
      case "months":
        return overviewSwitch() + this._renderMonths();
      case "dashboard":
        return overviewSwitch() + this._renderDashboard();
      case "stats":
        return this._renderStats();
      case "households":
        return this._renderHouseholds();
      case "rules":
        return this._renderRules();
      default:
        return this._renderBalanceCard() + this._renderTimeline(timelineSwitch());
    }
  }

  /** Round „+“ button: add a spending to a budget or a new entry from every page. */
  _renderFab() {
    if (this._view === "households" || this._view === "stats" || this._view === "rules") return "";
    const budgets = this._budgets();
    const menu = this._fabOpen
      ? `<div class="fab-menu" role="menu">
          ${budgets.length ? `<button role="menuitem" data-action="spending-new">${this._icon("mdi:cart-outline", 20)}<span>${tr("Ausgabe erfassen", "Add spending")}</span></button>` : ""}
          <button role="menuitem" data-action="new-item">${this._icon("mdi:playlist-plus", 20)}<span>${tr("Neuer Posten", "New entry")}</span></button>
        </div>`
      : "";
    return `${menu}<button class="fab ${this._fabOpen ? "open" : ""}" data-action="${budgets.length ? "fab" : "new-item"}" aria-label="${budgets.length ? tr("Hinzufügen", "Add") : tr("Neuer Posten", "New entry")}" aria-expanded="${!!this._fabOpen}">${this._icon("mdi:plus", 28)}</button>`;
  }

  /** Short note at the bottom, e.g. „Posten gelöscht · Rückgängig“. */
  _showToast(text, undo = null) {
    clearTimeout(this._toastTimer);
    this._toast = { text, undo };
    this._toastTimer = setTimeout(() => {
      this._toast = null;
      if (this.isConnected) this._render();
    }, 10000);
  }

// ------------------------------------------------------------ statistics

  // ---------------------------------------------------------------- dialogs

  _renderDialog() {
    const d = this._dialog;
    let body = "";
    if (d.type === "item") body = this._renderItemForm(d);
    if (d.type === "balance") body = this._renderBalanceForm();
    if (d.type === "confirm") body = this._renderConfirmForm(d);
    if (d.type === "household") body = this._renderHouseholdForm(d);
    if (d.type === "import") body = this._renderImportForm(d);
    if (d.type === "csv") body = this._renderCsvForm(d);
    if (d.type === "notice") body = this._renderNotice(d);
    if (d.type === "spending") body = this._renderSpendingForm(d);
    if (d.type === "assign") body = this._renderAssignForm(d);
    if (d.type === "csv-map") body = this._renderColumnForm(d);
    if (d.type === "setup") body = this._renderSetup(d);
    if (d.type === "demo-exit") body = this._renderDemoExit();
    if (d.type === "rule") body = this._renderRuleForm(d);
    return `<div class="overlay" data-action="close-overlay"><div class="dialog ${d.type === "setup" ? "setup-dialog" : ""}" role="dialog" aria-modal="true">${body}</div></div>`;
  }

  _renderDemoExit() {
    return `<h2>${tr("Demo beenden?", "End the demo?")}</h2>
      <p>${tr("Alles, was du in der Demo angelegt oder geändert hast, wird verworfen. Deine eigenen Daten waren die ganze Zeit getrennt und sind unverändert.", "Everything you added or changed in the demo is thrown away. Your own data were kept apart the whole time and are unchanged.")}</p>
      <p class="hint">${tr("Die Demo läuft nur bei dir. Andere Nutzer sehen sie nicht.", "The demo only runs for you. Other users don't see it.")}</p>
      <div class="demo-actions">
        <button data-action="demo-stop" data-then="setup">${tr("Beenden und selbst einrichten", "End and set up my own")}</button>
        <button class="secondary" data-action="demo-stop">${tr("Beenden, zurück zu meinen Daten", "End, back to my data")}</button>
        <button class="link" data-action="close">${tr("Weiter ausprobieren", "Keep trying")}</button>
      </div>`;
  }

  _toggleIncognito() {
    this._incognito = !this._incognito;
    try {
      localStorage.setItem(INCOGNITO_KEY, this._incognito ? "1" : "0");
    } catch (err) {
      // Storage blocked: the mode still works until the page is reloaded.
    }
    this._render();
  }
}

// The views, dialogs and event handlers live in their own files as classes; their
// methods become methods of the panel. A name used twice is an error, not an override.
for (const part of [StatsView, TimelineView, Budgets, ItemsView, DashboardView, HouseholdsView, ItemDialog, ImportDialog, SetupWizard, RulesView, Events]) {
  for (const name of Object.getOwnPropertyNames(part.prototype)) {
    if (name === "constructor") continue;
    if (Object.prototype.hasOwnProperty.call(HaushaltsbuchPanel.prototype, name)) throw new Error(`Haushaltsbuch: ${name} is defined twice`);
    Object.defineProperty(HaushaltsbuchPanel.prototype, name, Object.getOwnPropertyDescriptor(part.prototype, name));
  }
}

customElements.define("haushaltsbuch-panel", HaushaltsbuchPanel);
