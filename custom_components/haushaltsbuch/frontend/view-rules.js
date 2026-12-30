/* Haushaltsbuch panel – Kategorie-Regeln under „Mehr“: list, order, and the dialog with a live preview.
 * Methods of the panel element, added to it in haushaltsbuch-panel.js. Plain ES module.
 */
import { tr, esc, shortDate } from "./format.js";
import { ruleMatches, findRule } from "./rules.js";

const FIELD_LABELS = {
  name: ["Empfänger", "Payee"],
  purpose: ["Verwendungszweck", "Purpose"],
  any: ["Empfänger oder Zweck", "Payee or purpose"],
};
const fieldLabel = (field) => tr(...(FIELD_LABELS[field] || FIELD_LABELS.name));

export class RulesView {
  _rules() {
    return this._state.user.settings?.category_rules || [];
  }

  /** What a rule leads to, as a coloured tag. */
  _ruleTarget(rule) {
    if (rule.item_id) {
      const item = this._state.items.find((i) => i.id === rule.item_id);
      if (!item) return `<span class="rule-tag missing">${tr("Posten gelöscht", "Entry deleted")}</span>`;
      const kind = item.schedule?.frequency === "budget" ? tr("Budget", "Budget") : tr("Posten", "Entry");
      return `<span class="rule-tag" style="--tint:${this._catColor(item.category)}">${this._icon(item.icon, 14)}${kind} ${esc(item.name)}</span>`;
    }
    return `<span class="rule-tag" style="--tint:${this._catColor(rule.category)}">${this._icon("mdi:tag-outline", 14)}${tr("Kategorie", "Category")} ${esc(rule.category)}</span>`;
  }

  _ruleSentence(rule) {
    return `${fieldLabel(rule.field)} ${tr("enthält", "contains")} <span class="rule-q">${esc(rule.text)}</span>${rule.words ? ` <small class="hint">${tr("(ganzes Wort)", "(whole word)")}</small>` : ""}`;
  }

  /** Per rule: transactions it takes, the latest one, and those an earlier rule already took. */
  _ruleHits(rules) {
    const rows = this._cleanLedger().rows;
    const hits = rules.map(() => ({ count: 0, last: null, earlier: 0, by: null }));
    for (const r of rows) {
      let first = -1;
      rules.forEach((rule, i) => {
        if (!ruleMatches(rule, r[2], r[6])) return;
        if (first < 0) {
          first = i;
          hits[i].count += 1;
          if (!hits[i].last || r[0] > hits[i].last) hits[i].last = r[0];
        } else {
          hits[i].earlier += 1;
          hits[i].by = rules[first].text;
        }
      });
    }
    return hits;
  }

  _renderRules() {
    const rules = this._rules();
    const rows = this._cleanLedger().rows;
    const hits = this._ruleHits(rules);
    const list = rules.length
      ? rules.map((rule, i) => {
          const h = hits[i];
          const info = !rows.length
            ? ""
            : [
                tr(`${h.count} Umsätze`, `${h.count} transactions`) + (h.last ? ` · ${tr("zuletzt", "latest")} ${shortDate(h.last)}` : ""),
                h.earlier ? tr(`${h.earlier} schon von „${esc(h.by)}“ erfasst`, `${h.earlier} already taken by “${esc(h.by)}”`) : "",
              ].filter(Boolean).join(" · ");
          return `<div class="rule-row">
            <div class="rule-move">
              <button class="icon-button" data-action="rule-move" data-index="${i}" data-delta="-1" ${i === 0 ? "disabled" : ""} aria-label="${tr("nach oben", "move up")}">${this._icon("mdi:chevron-up", 20)}</button>
              <button class="icon-button" data-action="rule-move" data-index="${i}" data-delta="1" ${i === rules.length - 1 ? "disabled" : ""} aria-label="${tr("nach unten", "move down")}">${this._icon("mdi:chevron-down", 20)}</button>
            </div>
            <button class="rule-main" data-action="rule-edit" data-index="${i}">
              <span>${this._ruleSentence(rule)}</span>
              <span>→ ${this._ruleTarget(rule)}</span>
              ${info ? `<small class="hint">${info}</small>` : ""}
            </button>
          </div>`;
        }).join("")
      : `<p class="hint">${tr("Noch keine Regel. Lege eine an oder wähle beim Zuordnen eines Umsatzes „Regel“.", "No rule yet. Add one, or choose “Rule” when assigning a transaction.")}</p>`;
    return `<div class="rules-head">
        <button class="icon-button" data-action="view" data-view="households" aria-label="${tr("Zurück", "Back")}">${this._icon("mdi:arrow-left", 22)}</button>
        <h2>${tr("Kategorie-Regeln", "Category rules")}</h2>
      </div>
      <div class="card">
        <p class="hint">${tr("Ordnen Umsätze aus dem Kontoauszug automatisch zu, beim Import und in der Statistik. Die oberste passende Regel gewinnt.", "Assign transactions from your bank statement automatically, on import and in the statistics. The topmost matching rule wins.")}</p>
        ${list}
        <div class="row-actions"><button class="small" data-action="rule-new">+ ${tr("Neue Regel", "New rule")}</button></div>
        ${rows.length ? "" : `<p class="hint">${tr("Wie viele Umsätze eine Regel trifft, siehst du, sobald Umsätze für die Statistik gespeichert sind.", "How many transactions a rule matches shows once transactions are saved for the statistics.")}</p>`}
      </div>
      <div class="card">
        <h3>${tr("Was gewinnt?", "What wins?")}</h3>
        <ol class="rule-order">
          <li>${tr("Von Hand zugeordnete Umsätze", "Transactions you assigned by hand")}</li>
          <li>${tr("Gemerkte Empfänger („Alle Umsätze von … gehören dazu“)", "Remembered payees (“All transactions from … belong to it”)")}</li>
          <li><b>${tr("Kategorie-Regeln", "Category rules")}</b>, ${tr("von oben nach unten", "top to bottom")}</li>
          <li>${tr("Kategorie der Bank", "The bank's category")}</li>
        </ol>
        <p class="hint">${tr("Regeln überschreiben nie, was du selbst festgelegt hast. Eine Regel auf ein Budget trägt beim nächsten CSV-Import die passenden Zahlungen als Ausgaben ein.", "Rules never override what you decided yourself. A rule pointing to a budget adds the matching payments as spendings at the next CSV import.")}</p>
      </div>`;
  }

  /** Mehr: one line with the number of rules. */
  _renderRulesRow(row) {
    const rules = this._rules();
    const first = rules[0];
    const text = rules.length
      ? tr(`${rules.length} ${rules.length === 1 ? "Regel" : "Regeln"} · z.B. „${first.text}“`, `${rules.length} ${rules.length === 1 ? "rule" : "rules"} · e.g. “${first.text}”`)
      : tr("z.B. Empfänger enthält „bäckerei“ → Lebensmittel", "e.g. payee contains “bakery” → Groceries");
    return row("view", "mdi:filter-variant", 3, tr("Kategorie-Regeln", "Category rules"), esc(text), 'data-view="rules"');
  }

  _ruleDialog(index = null, preset = null) {
    const rule = index === null ? { field: "name", text: "", words: false, category: "", ...preset } : { ...this._rules()[index] };
    const item = rule.item_id && this._state.items.find((i) => i.id === rule.item_id);
    const kind = !rule.item_id ? "category" : item?.schedule?.frequency === "budget" ? "budget" : "item";
    return { type: "rule", index, rule, kind };
  }

  _renderRuleForm(d) {
    const r = d.rule;
    const budgets = this._state.items.filter((i) => i.schedule?.frequency === "budget");
    const regular = this._state.items.filter((i) => i.schedule?.frequency !== "budget");
    const kind = (k, label) => `<button type="button" class="${d.kind === k ? "active" : ""}" data-action="rule-kind" data-kind="${k}">${label}</button>`;
    const option = (i) => `<option value="${esc(i.id)}" ${r.item_id === i.id ? "selected" : ""}>${esc(i.name)}${i.editable === false ? ` (${esc(i.owner_name)})` : ""}</option>`;
    const target = d.kind === "category"
      ? `<label class="full suggest-field">${tr("Kategorie", "Category")}<input name="category" maxlength="60" autocomplete="off" required value="${esc(r.category || "")}" placeholder="${tr("Auswählen oder neue eingeben", "Pick one or type a new one")}"><div class="suggest" hidden></div></label>`
      : `<label class="full">${d.kind === "budget" ? tr("Budget", "Budget") : tr("Posten", "Entry")}<select name="item_id" required>
          <option value="" disabled ${r.item_id ? "" : "selected"}>${tr("Bitte wählen", "Please choose")}</option>
          ${(d.kind === "budget" ? budgets : regular).map(option).join("")}
        </select></label>`;
    return `<form data-form="rule">
      <h2>${d.index === null ? tr("Neue Regel", "New rule") : tr("Regel bearbeiten", "Edit rule")}</h2>
      <div class="hint">${tr("Wenn", "If")}</div>
      <div class="grid">
        <label>${tr("Feld", "Field")}<select name="field">${Object.keys(FIELD_LABELS).map((f) => `<option value="${f}" ${r.field === f ? "selected" : ""}>${fieldLabel(f)}</option>`).join("")}</select></label>
        <label>${tr("enthält", "contains")}<input name="text" maxlength="60" required autocomplete="off" value="${esc(r.text || "")}" placeholder="${tr("z.B. bäckerei", "e.g. bakery")}"></label>
      </div>
      <label class="check"><input type="checkbox" name="words" ${r.words ? "checked" : ""}> ${tr("nur ganze Wörter", "whole words only")} <small class="hint">${tr("(empfohlen bei kurzen Wörtern)", "(recommended for short words)")}</small></label>
      <div class="hint">${tr("dann", "then")}</div>
      <div class="segmented setup-seg">${kind("category", tr("Kategorie", "Category"))}${kind("budget", tr("Budget", "Budget"))}${kind("item", tr("Posten", "Entry"))}</div>
      <div class="grid">${target}</div>
      <div class="rule-preview">${this._rulePreview(d)}</div>
      ${this._error ? `<div class="error">${esc(this._error)}</div>` : ""}
      <div class="dialog-actions">
        ${d.index === null ? "<span></span>" : `<button type="button" class="danger" data-action="rule-delete">${tr("Löschen", "Delete")}</button>`}
        <div>
          <button type="button" class="secondary" data-action="close">${tr("Abbrechen", "Cancel")}</button>
          <button type="submit">${tr("Speichern", "Save")}</button>
        </div>
      </div>
    </form>`;
  }

  /** Live preview: how many saved transactions fit, a few of them, and what stays as it is. */
  _rulePreview(d) {
    const r = d.rule;
    const rows = this._cleanLedger().rows;
    if (!String(r.text || "").trim()) return `<p class="hint">${tr("Gib ein Wort ein, dann siehst du hier, welche Umsätze passen.", "Type a word to see which transactions match.")}</p>`;
    if (!rows.length) return `<p class="hint">${tr("Noch keine Umsätze gespeichert: Die Regel wirkt beim nächsten Import.", "No transactions saved yet: the rule works from the next import.")}</p>`;
    const catOf = this._statsCategories();
    const others = this._rules().filter((_, i) => i !== d.index);
    const earlier = d.index === null ? [] : others.slice(0, d.index);
    const matches = rows.filter((x) => ruleMatches(r, x[2], x[6]));
    const loose = r.words ? rows.filter((x) => !ruleMatches(r, x[2], x[6]) && ruleMatches({ ...r, words: false }, x[2], x[6])) : [];
    const own = matches.filter((x) => {
      const c = catOf(x);
      return c.manual || (c.item && !c.rule);
    });
    const taken = matches.filter((x) => !own.includes(x) && findRule(earlier, x[2], x[6]));
    const now = (x) => {
      const c = catOf(x);
      return c.item ? c.item.name : c.main;
    };
    const line = (x, strike = false) => `<div class="rule-hit ${strike ? "strike" : ""}"><span><b>${esc(x[2] || "?")}</b><small>${shortDate(x[0])} · ${strike ? tr("passt nicht mehr, gut so", "no longer matches") : `${tr("bisher", "now")}: ${esc(now(x))}`}</small></span><span>${this._moneyPlain(x[1])}</span></div>`;
    const recent = matches.slice(-4).reverse();
    return `<div class="hint">${tr("Vorschau", "Preview")}: <b>${tr(`${matches.length} Umsätze`, `${matches.length} transactions`)}</b> ${tr("passen", "match")}${loose.length ? tr(`, ${loose.length} fallen durch „nur ganze Wörter“ raus`, `, ${loose.length} drop out with “whole words only”`) : ""}</div>
      ${recent.length || loose.length ? `<div class="rule-hits">${recent.map((x) => line(x)).join("")}${loose.slice(-2).reverse().map((x) => line(x, true)).join("")}</div>` : ""}
      ${own.length ? `<p class="rule-note">${tr(`${own.length} davon hast du schon von Hand zugeordnet. Die bleiben, wie sie sind.`, `You already assigned ${own.length} of them by hand. They stay as they are.`)}</p>` : ""}
      ${taken.length ? `<p class="rule-note">${tr(`${taken.length} nimmt schon eine Regel weiter oben.`, `${taken.length} are already taken by a rule further up.`)}</p>` : ""}`;
  }

  /** The rule as the form shows it right now. */
  _ruleFromForm(form) {
    const d = this._dialog;
    const f = new FormData(form);
    const rule = { ...d.rule, field: f.get("field") || "name", text: String(f.get("text") || "").trim(), words: Boolean(f.get("words")) };
    if (d.kind === "category") {
      delete rule.item_id;
      rule.category = String(f.get("category") ?? rule.category ?? "").trim();
    } else {
      delete rule.category;
      rule.item_id = f.get("item_id") || (this._state.items.some((i) => i.id === rule.item_id && (i.schedule?.frequency === "budget") === (d.kind === "budget")) ? rule.item_id : "");
    }
    d.rule = rule;
    return rule;
  }

  /** Typing in the rule dialog: only the preview is drawn again, so the cursor stays. */
  _ruleInput(el) {
    const form = el.closest('form[data-form="rule"]');
    if (!form || this._dialog?.type !== "rule") return;
    this._ruleFromForm(form);
    const box = form.querySelector(".rule-preview");
    if (box) box.innerHTML = this._rulePreview(this._dialog);
  }

  _ruleSubmit(form) {
    const d = this._dialog;
    const rule = this._ruleFromForm(form);
    if (!rule.text) this._error = tr("Bitte ein Wort eingeben.", "Please enter a word.");
    else if (d.kind === "category" && !rule.category) this._error = tr("Bitte eine Kategorie eingeben.", "Please enter a category.");
    else if (d.kind !== "category" && !rule.item_id) this._error = tr("Bitte auswählen, wohin die Umsätze gehören.", "Please choose where the transactions belong.");
    if (this._error) {
      this._render();
      return;
    }
    const rules = [...this._rules()];
    if (d.index === null) rules.push(rule);
    else rules[d.index] = rule;
    this._dialog = null;
    this._error = null;
    this._saveSpecialSettings({ category_rules: rules });
  }

  _ruleClick(action, target) {
    const rules = [...this._rules()];
    if (action === "rule-new") this._dialog = this._ruleDialog();
    else if (action === "rule-edit") this._dialog = this._ruleDialog(Number(target.dataset.index));
    else if (action === "rule-kind") {
      const form = target.closest("form");
      this._ruleFromForm(form);
      this._dialog.kind = target.dataset.kind;
      if (this._dialog.kind === "category") delete this._dialog.rule.item_id;
      else this._dialog.rule.item_id = "";
    } else if (action === "rule-delete") {
      rules.splice(this._dialog.index, 1);
      this._dialog = null;
      this._saveSpecialSettings({ category_rules: rules });
      return;
    } else if (action === "rule-move") {
      const i = Number(target.dataset.index);
      const j = i + Number(target.dataset.delta);
      if (j < 0 || j >= rules.length) return;
      [rules[i], rules[j]] = [rules[j], rules[i]];
      this._saveSpecialSettings({ category_rules: rules });
      return;
    }
    this._error = null;
    this._render();
  }
}
