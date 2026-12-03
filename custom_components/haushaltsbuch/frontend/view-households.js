/* Haushaltsbuch panel – Tab „Mehr“: export/import, households, balances, backups.
 * Methods of the panel element, added to it in haushaltsbuch-panel.js. Plain ES module.
 */
import { tr, DATE_LOCALE, esc, iso, today } from "./format.js";

export class HouseholdsView {
  _renderHouseholds() {
    const hs = this._state.households;
    return `${this._renderStartHelp()}<div class="card">
      <h3>${tr("Importieren und Exportieren", "Import and export")}${this._help(tr("Importieren nimmt eine Export-Datei des Haushaltsbuchs oder Umsätze aus deiner Banking-App (CSV jeder Bank, Outbank, CAMT.053). Aus den Umsätzen schlägt das Haushaltsbuch wiederkehrende Abbuchungen vor und füllt die Statistik. Exportieren speichert deine eigenen Posten als Datei.", "Import takes a Household Budget export file or transactions from your banking app (CSV from any bank, Outbank, CAMT.053). From transactions, recurring payments are suggested and the statistics are filled. Export saves your own entries as a file."))}</h3>
      <p class="hint">${tr("Umsätze aus der Banking-App oder eine Export-Datei.", "Transactions from your banking app or an export file.")}</p>
      <div class="row-actions">
        <button class="small" data-action="import">${tr("Importieren", "Import")} …</button>
        <button class="secondary small" data-action="export">${tr("Meine Posten exportieren", "Export my entries")}</button>
      </div>
    </div>
    <div class="card">
      <div class="card-head">
        <h3>${tr("Haushaltsbücher", "Households")}${this._help(tr("In einem Haushaltsbuch siehst du die Posten aller Mitglieder zusammen. Deine Posten bleiben privat, bis du sie beim Bearbeiten einem Haushalt zuordnest. Oben rechts wechselst du zwischen „Meine Posten“ und einem Haushalt.", "A household shows the entries of all its members together. Your entries stay private until you assign them to a household while editing. Switch between “My entries” and a household at the top right."))}</h3>
        <button class="small" data-action="new-household">+ ${tr("Haushalt anlegen", "Add household")}</button>
      </div>
      ${hs.length ? "" : `<p class="hint">${tr("Noch kein Haushaltsbuch.", "No household yet.")}</p>`}
    </div>
    ${hs.length ? hs
      .map(
        (h) => `<div class="card">
          <div class="row-between">
            <h3>${esc(h.name)}</h3>
            <div class="actions">
              ${h.is_creator ? `<button class="secondary" data-action="edit-household" data-id="${esc(h.id)}">${tr("Bearbeiten", "Edit")}</button>` : `<button class="secondary" data-action="leave-household" data-id="${esc(h.id)}">${tr("Verlassen", "Leave")}</button>`}
            </div>
          </div>
          <div class="entry-meta">${tr("Mitglieder", "Members")}: ${h.member_names.map(esc).join(", ")}</div>
          <label class="switch-row">
            <input type="checkbox" data-change="entities" data-id="${esc(h.id)}" ${h.entities ? "checked" : ""}>
            <span>${tr("Als Kalender und Sensoren in Home Assistant anlegen", "Create a calendar and sensors in Home Assistant")}<br><small>${tr("Diese Entitäten können alle Home-Assistant-Nutzer sehen.", "All Home Assistant users can see these entities.")}</small></span>
          </label>
        </div>`
      )
      .join("") : ""}
    ${this._state.user.is_admin && !this._demo ? this._renderBackups() : ""}`;
  }

  /** „Hilfe zum Start“: the setup wizard (and later more) at any time. */
  _renderStartHelp() {
    const row = (action, icon, color, title, text, attrs = "") => `<button class="menu-row" data-action="${action}" ${attrs}>
        <span class="entry-icon" style="--tint:var(--viz-${color})">${this._icon(icon, 22)}</span>
        <span class="menu-text"><b>${title}</b><small>${text}</small></span>
        ${this._icon("mdi:chevron-right", 22)}
      </button>`;
    return `<div class="card menu-card">
      <h3>${tr("Hilfe zum Start", "Getting started")}</h3>
      ${this._demo ? "" : row("setup-open", "mdi:auto-fix", 1, tr("Einrichtungs-Assistent", "Setup wizard"), this._state.items.length ? tr("Gehalt, feste Kosten und Budgets Schritt für Schritt dazunehmen", "Add salary, fixed costs and budgets step by step") : tr("Gehalt, feste Kosten und Budgets Schritt für Schritt", "Salary, fixed costs and budgets step by step"))}
      ${this._demo
        ? row("demo-exit", "mdi:flask-off-outline", 4, tr("Demo beenden", "End the demo"), tr("Beispieldaten verwerfen, zurück zu deinen Daten", "Discard the sample data, back to your data"))
        : row("demo-start", "mdi:flask-outline", 4, tr("Demo ansehen", "Try the demo"), tr("Beispieldaten ausprobieren, deine Daten bleiben unberührt", "Try it with sample data, your data stay untouched"))}
      ${this._renderRulesRow(row)}
    </div>`;
  }

  _renderBackups() {
    const reasons = {
      manual: tr("von Hand", "manual"),
      csv_import: tr("vor CSV-Import", "before CSV import"),
      before_restore: tr("vor Wiederherstellen", "before restore"),
      before_update: tr("vor Update der Daten", "before data update"),
      upload: tr("hochgeladene Datei", "uploaded file"),
    };
    const list = this._backups?.backups || [];
    const when = (created) => {
      const d = new Date(created);
      return `${d.toLocaleDateString(DATE_LOCALE, { day: "2-digit", month: "2-digit", year: "numeric" })}, ${d.toLocaleTimeString(DATE_LOCALE, { hour: "2-digit", minute: "2-digit" })}`;
    };
    return `<div class="card">
      <div class="card-head">
        <h3>${tr("Sicherungen", "Backups")}${this._help(tr(`Sichert alles: Posten, Haushalte, Kontostände und die Umsätze der Statistik, für alle Nutzer. Automatisch vor jedem CSV-Import, vor jedem Wiederherstellen und wenn ein Update das Datenformat ändert. Die letzten 30 liegen in ${this._backups?.folder || "/config/haushaltsbuch_backups"} und sind auch in den normalen Home-Assistant-Backups enthalten.`, `Backs up everything: entries, households, balances and the statistics transactions, for all users. Automatically before every CSV import, every restore and whenever an update changes the data layout. The last 30 are kept in ${this._backups?.folder || "/config/haushaltsbuch_backups"} and are part of normal Home Assistant backups too.`))}</h3>
        <button class="small" data-action="backup-create">${tr("Jetzt sichern", "Back up now")}</button>
      </div>
      <p class="hint">${tr("Alles, für alle Nutzer. Automatisch vor Importen und Updates. Nur Admins sehen das.", "Everything, for all users. Automatically before imports and updates. Only admins see this.")}</p>
      ${list.length ? `<div class="backup-list">${list
        .map((b) => `<div class="backup-row">
          <div class="entry-main">
            <div class="entry-name">${when(b.created)}</div>
            <div class="entry-meta">${esc(reasons[b.reason] || b.reason)} · ${tr(`${b.items} Posten`, `${b.items} entries`)}${b.households ? ` · ${tr(`${b.households} Haushalte`, `${b.households} households`)}` : ""}${b.rows ? ` · ${tr(`${b.rows} Umsätze`, `${b.rows} transactions`)}` : ""} · ${Math.max(1, Math.round(b.size / 1024))} KB</div>
          </div>
          <div class="backup-actions">
            <button class="secondary small" data-action="backup-download" data-id="${esc(b.id)}">${tr("Herunterladen", "Download")}</button>
            <button class="secondary small" data-action="backup-restore" data-id="${esc(b.id)}" data-created="${esc(when(b.created))}">${tr("Zurückspielen", "Restore")}</button>
          </div>
        </div>`)
        .join("")}</div>` : `<p class="hint">${tr("Noch keine Sicherung vorhanden.", "No backup yet.")}</p>`}
      <div class="row-actions">
        <button class="secondary small" data-action="backup-upload">${tr("Sicherungsdatei zurückspielen …", "Restore from file …")}</button>
        <input type="file" accept=".json,application/json" data-change="backup-file" hidden>
      </div>
    </div>`;
  }

  async _downloadJson(name, data) {
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const file = new File([blob], name, { type: "application/json" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch (err) {
        if (err.name === "AbortError") return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  _restoreFinished(summary) {
    setTimeout(() => {
      this._dialog = {
        type: "notice",
        title: tr("Zurückgespielt", "Restored"),
        text: tr(`Der Stand vom ${new Date(summary.created).toLocaleString(DATE_LOCALE)} ist wieder da (${summary.items} Posten). Der Stand davor wurde vorher gesichert.`, `The state of ${new Date(summary.created).toLocaleString(DATE_LOCALE)} is back (${summary.items} entries). The state before was backed up first.`),
      };
      this._render();
    });
  }

  _renderBalanceForm() {
    const b = this._scopeBalance();
    return `<form data-form="balance">
      <h2>${this._isHousehold() ? tr("Haushaltskonto setzen", "Set household balance") : tr("Kontostand setzen", "Set balance")}</h2>
      <p class="hint">${tr("Trage den Stand aus deiner Banking-App ein. Alle Buchungen bis einschließlich zu diesem Datum gelten als enthalten.", "Enter the balance from your banking app. All bookings up to and including this date count as included.")}</p>
      <div class="grid">
        <label>${tr("Kontostand", "Balance")} (${esc(this._state.currency)})<input name="balance" ${this._amountAttrs(true)} required value="${this._amountValue(b.balance)}"></label>
        <label>${tr("Stand vom", "As of")}<input name="balance_date" type="date" required value="${iso(today())}"></label>
      </div>
      <div class="dialog-actions"><span></span><div>
        <button type="button" class="secondary" data-action="close">${tr("Abbrechen", "Cancel")}</button>
        <button type="submit">${tr("Speichern", "Save")}</button>
      </div></div>
    </form>`;
  }

  _renderHouseholdForm(d) {
    const h = d.household || { name: "", members: [this._state.user.id] };
    return `<form data-form="household">
      <h2>${h.id ? tr("Haushalt bearbeiten", "Edit household") : tr("Haushalt anlegen", "Add household")}</h2>
      <div class="grid">
        <label class="full">${tr("Name", "Name")}<input name="name" required maxlength="60" value="${esc(h.name)}" placeholder="${tr("z.B. Familie", "e.g. Family")}"></label>
      </div>
      <div class="members">
        <div class="label">${tr("Mitglieder", "Members")}</div>
        ${this._state.users
          .map(
            (u) => `<label class="check"><input type="checkbox" name="members" value="${esc(u.id)}" ${h.members.includes(u.id) ? "checked" : ""} ${u.id === this._state.user.id ? "disabled checked" : ""}> ${esc(u.name)}</label>`
          )
          .join("")}
      </div>
      <div class="dialog-actions">
        ${h.id ? `<button type="button" class="danger" data-action="delete-household">${tr("Löschen", "Delete")}</button>` : "<span></span>"}
        <div>
          <button type="button" class="secondary" data-action="close">${tr("Abbrechen", "Cancel")}</button>
          <button type="submit">${tr("Speichern", "Save")}</button>
        </div>
      </div>
    </form>`;
  }
}
