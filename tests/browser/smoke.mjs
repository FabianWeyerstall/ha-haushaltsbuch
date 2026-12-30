// Browser smoke test against a real Home Assistant (started by run.sh):
// sets up the integration, adds a few entries, then opens every tab and the
// main dialogs, imports the Outbank sample and checks the statistics.
// Fails on any JavaScript error, failed panel file or step without content.
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const { chromium } = createRequire(import.meta.url)("playwright");
const HA = process.env.HA_URL || "http://127.0.0.1:8123";
const SAMPLE = new URL("../panel/fixtures/outbank-ein-konto.csv", import.meta.url).pathname;
const CLIENT = `${HA}/`;

async function api(path, body, token) {
  const res = await fetch(`${HA}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  assert.ok(res.ok, `${path}: ${res.status} ${await res.clone().text()}`);
  return res.json();
}

// ---------------------------------------------------------------- onboarding
const { auth_code: code } = await api("/api/onboarding/users", { client_id: CLIENT, name: "Anna", username: "anna", password: "smoke-test-123", language: "de" });
const tokenRes = await fetch(`${HA}/auth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: CLIENT }) });
const tokens = await tokenRes.json();
const token = tokens.access_token;
await api("/api/onboarding/core_config", {}, token);
await api("/api/onboarding/analytics", {}, token);
await api("/api/onboarding/integration", { client_id: CLIENT, redirect_uri: `${HA}/?auth_callback=1` }, token);
const flow = await api("/api/config/config_entries/flow", { handler: "haushaltsbuch" }, token);
const entry = await api(`/api/config/config_entries/flow/${flow.flow_id}`, {}, token);
assert.equal(entry.type, "create_entry", JSON.stringify(entry));

// -------------------------------------------------------------------- browser
const browser = await chromium.launch();
const SHOTS = process.env.SCREENSHOTS; // optional folder: one picture per step
// VIEWPORT=390x844 runs the same steps at phone width.
const [vw, vh] = (process.env.VIEWPORT || "1280x900").split("x").map(Number);
// COLOR_SCHEME=dark shows the dark theme (Home Assistant follows the system setting).
const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: SHOTS ? 2 : 1, locale: "de-DE", timezoneId: "Europe/Berlin", colorScheme: process.env.COLOR_SCHEME || "light" });
const errors = [];
// Noise of the Home Assistant frontend itself (page transitions), not of the panel.
const HA_NOISE = /Transition was skipped|Cannot parse given Error object|favicon|manifest\.json/;
page.on("pageerror", (e) => { if (!HA_NOISE.test(e.message)) errors.push(`JavaScript: ${e.message}`); });
page.on("console", (m) => { if (m.type() === "error" && !HA_NOISE.test(m.text())) errors.push(`Console: ${m.text()}`); });
page.on("response", (r) => { if (r.url().includes("/haushaltsbuch_static/") && r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });

await page.goto(`${HA}/auth/providers`);
await page.evaluate(([t, ha]) => localStorage.setItem("hassTokens", JSON.stringify({ ...t, hassUrl: ha, clientId: `${ha}/`, expires: Date.now() + 1800e3 })), [tokens, HA]);
await page.goto(`${HA}/haushaltsbuch`);
const panel = page.locator("haushaltsbuch-panel");
try {
  await panel.waitFor({ timeout: 60000 });
} catch (err) {
  console.error(`Panel did not appear at ${page.url()}\n${errors.join("\n")}\n${(await page.locator("body").innerText()).slice(0, 500)}`);
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/no-panel.png` });
  throw err;
}

// ------------------------------------------------------------ setup wizard
// A new user without entries gets the wizard; it creates salary, fixed costs,
// budgets and balance. Afterwards everything is removed again for the steps below.
const shown = () => panel.evaluate((el) => [...el.shadowRoot.children].map((c) => c.innerText || "").join("\n"));
const wizard = [];
const wz = async (name, action, expect) => {
  try {
    await action();
    await page.waitForTimeout(500);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/Assistent-${name}.png` });
    if (expect && !(await shown()).includes(expect)) wizard.push(`Assistent ${name}: "${expect}" not shown`);
    else console.log(`ok   Assistent ${name}`);
  } catch (err) {
    wizard.push(`Assistent ${name}: ${err.message.split("\n")[0]}`);
  }
};
const next = () => panel.locator('form[data-form="setup"] button[type="submit"]').click();
await page.waitForTimeout(1500);
await wz("Start", async () => {}, "Willkommen im Haushaltsbuch");
await wz("Gehalt", () => panel.locator('[data-action="setup-start"]').click(), "Dein Gehalt");
await wz("Feste Kosten", async () => {
  await panel.locator('[data-setup="salary.amount"]').fill("2700");
  await next();
}, "Feste Kosten");
await wz("Betrag fehlt", async () => {
  await panel.locator('[data-setup="fixed.1.on"]').check();
  await next();
}, "fehlt der Betrag");
await wz("Budgets", async () => {
  await panel.locator('[data-setup="fixed.0.amount"]').fill("850");
  await panel.locator('[data-setup="fixed.1.amount"]').fill("74");
  await next();
}, "Ungeplantes");
await wz("Kontostand", async () => {
  await panel.locator('[data-setup="budgets.0.amount"]').fill("400");
  await panel.locator('[data-setup="budgets.4.on"]').check();
  await next();
}, "Bleibt pro Monat übrig");
await wz("Fertig", async () => {
  await panel.locator('[data-setup="balance"]').fill("1500");
  await next();
  await page.waitForTimeout(2500);
}, "Das ist dein Monat");
await wz("angelegt", async () => {
  const st = await page.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "haushaltsbuch/state" }));
  const names = st.items.map((i) => i.name).sort();
  assert.deepEqual(names, ["Gehalt", "Lebensmittel", "Miete", "Strom", "Ungeplantes"]);
  const salary = st.items.find((i) => i.name === "Gehalt");
  assert.equal(st.user.settings.salary_item_id, salary.id, "salary month");
  assert.equal(st.user.settings.setup_done, true);
  assert.equal(salary.start_date.slice(8), "31", "last workday keeps the 31st");
  assert.equal(salary.weekend_shift, "previous");
  assert.equal(st.items.find((i) => i.name === "Miete").start_date.slice(8), "01");
  assert.equal(st.items.find((i) => i.name === "Ungeplantes").amount, 0);
  assert.equal(st.user.balance, 1500);
});
await wz("Zur Zeitleiste", () => panel.locator('[data-action="setup-finish"]').click(), "Frei bis");
await wz("kommt nicht wieder", async () => {
  await page.evaluate(async () => {
    const hass = document.querySelector("home-assistant").hass;
    const st = await hass.callWS({ type: "haushaltsbuch/state" });
    for (const i of st.items) await hass.callWS({ type: "haushaltsbuch/item/delete", item_id: i.id });
    await hass.callWS({ type: "haushaltsbuch/settings", settings: { ...st.user.settings, salary_item_id: null } });
  });
  await page.reload();
  await panel.waitFor();
  await page.waitForTimeout(2000);
  assert.ok(!(await shown()).includes("Willkommen"), "wizard opens only once");
});

await page.evaluate(async () => {
  const hass = document.querySelector("home-assistant").hass;
  const t = new Date();
  const d = (n) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + n).toISOString().slice(0, 10);
  const save = (item) => hass.callWS({ type: "haushaltsbuch/item/save", item });
  await save({ name: "Gehalt", direction: "income", amount: 2700, category: "Gehalt", icon: "mdi:briefcase", start_date: d(-40), schedule: { frequency: "monthly", interval: 1 }, certainty: "sicher" });
  await save({ name: "Strom", direction: "expense", amount: 74, category: "Strom", icon: "mdi:flash", start_date: d(-20), schedule: { frequency: "monthly", interval: 1 } });
  await save({ name: "GEZ", direction: "expense", amount: 55.08, category: "Rundfunk", icon: "mdi:radio-tower", start_date: d(15), schedule: { frequency: "monthly", interval: 3 }, certainty: "sicher" });
  await save({ name: "Lebensmittel", direction: "expense", amount: 400, category: "Lebensmittel", icon: "mdi:cart", start_date: d(-60), schedule: { frequency: "budget" } });
  await hass.callWS({ type: "haushaltsbuch/balance", scope: "me", balance: 1500 });
});
await page.reload();
await panel.waitFor();
await page.waitForTimeout(2000);

const text = () => panel.evaluate((el) => [...el.shadowRoot.children].map((c) => c.innerText || "").join("\n"));
const failed = [];
async function step(name, action, expect) {
  try {
    await action();
    await page.waitForTimeout(700);
    const shown = await text();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[^\wäöüÄÖÜß-]+/g, "-")}.png` });
    if (expect && !shown.includes(expect)) failed.push(`${name}: "${expect}" not shown`);
    else console.log(`ok   ${name}`);
  } catch (err) {
    failed.push(`${name}: ${err.message.split("\n")[0]}`);
  }
}
const click = (selector) => () => panel.locator(selector).first().click({ timeout: 10000 });
// Tabs and the switches inside a tab (Liste/Kalender, Überblick/Monate) share data-view.
const tab = (view) => click(`[data-action="view"][data-view="${view}"]`);
const close = async () => { const c = panel.locator('[data-action="close"]').first(); if (await c.count()) await c.click(); await page.waitForTimeout(300); };

await step("Zeitleiste", tab("timeline"), "Strom");
await step("Hauptzahlen zählen hoch", async () => {
  await page.waitForTimeout(1000);
  const figures = await panel.evaluate((el) => ({
    counted: [...(el._counted || [])],
    wrong: [...el.shadowRoot.querySelectorAll("[data-count]")]
      .filter((x) => x.textContent !== el._moneyString(Number(x.dataset.value), "signed" in x.dataset))
      .map((x) => `${x.dataset.count}: ${x.textContent}`),
  }));
  assert.ok(figures.counted.includes("hero") && figures.counted.includes("balance"), `counted ${figures.counted}`);
  assert.deepEqual(figures.wrong, [], "figures end on their real value");
});
await step("Kontostand bearbeiten", click('[data-action="edit-balance"]'), "Kontostand"); await close();
await step("Kalender", async () => {
  await tab("calendar")();
  await page.waitForTimeout(700);
  // GEZ is due in 15 days: from mid-month on that is on next month's page.
  const t = new Date();
  const due = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 15).toISOString().slice(0, 7);
  const shownMonth = new Date(t.getFullYear(), t.getMonth(), 15).toISOString().slice(0, 7);
  if (due !== shownMonth) await click('[data-action="month"][data-delta="1"]')();
}, "GEZ");
await step("Posten", tab("items"), "feste Kosten");
await step("Posten anlegen", click('[data-action="new-item"]'), "Betrag"); await close();
await step("Posten bearbeiten", click('[data-action="edit-item"]'), "Betrag"); await close();
await step("Vorlage Haus", async () => {
  await click('[data-action="new-item"]')();
  await panel.locator('button.template', { hasText: "Haus" }).first().click();
}, "Haus"); await close();
await step("Posten duplizieren", async () => {
  await panel.locator('[data-action="edit-item"]', { hasText: "Strom" }).first().click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/Posten-mit-Duplizieren.png` });
  await click('[data-action="duplicate-item"]')();
}, "Kopie von „Strom“");
await step("Kopie speichern", async () => {
  await panel.locator('input[name="name"]').fill("Strom Garage");
  await panel.locator('form[data-form="item"] button[type="submit"]').click();
  await page.waitForTimeout(1500);
}, "Strom Garage");
await step("Kopie hat alle Einstellungen", async () => {
  const items = await page.evaluate(async () => (await document.querySelector("home-assistant").hass.callWS({ type: "haushaltsbuch/state" })).items);
  const original = items.find((i) => i.name === "Strom");
  const copy = items.find((i) => i.name === "Strom Garage");
  assert.ok(copy && copy.id !== original.id, "copy saved as a new entry");
  for (const key of ["direction", "amount", "category", "icon", "start_date", "schedule", "certainty"]) {
    assert.deepEqual(copy[key], original[key], key);
  }
});
await step("Übersicht", tab("dashboard"), "Kurz gesagt");
await step("Monate", tab("months"), "Monatsübersicht");
await step("Monat aufklappen", click('[data-action="toggle-month"]'), "von 400");
await step("Übersicht Budgets", tab("dashboard"), "Lebensmittel");
await step("Budget-Ausgabe", click('[data-action="spending-new"]'), "Lebensmittel"); await close();
await step("Plus-Knopf", click('[data-action="fab"]'), "Ausgabe erfassen");
await step("Plus-Knopf Ausgabe", click('.fab-menu [data-action="spending-new"]'), "Ausgabe erfassen"); await close();
await step("Budget überzogen", async () => {
  await page.evaluate(async () => {
    const hass = document.querySelector("home-assistant").hass;
    await hass.callWS({ type: "haushaltsbuch/item/save", item: { name: "Essen gehen", direction: "expense", amount: 100, category: "Freizeit", icon: "mdi:silverware-fork-knife", start_date: "2020-01-01", schedule: { frequency: "budget" } } });
    const st = await hass.callWS({ type: "haushaltsbuch/state" });
    const budget = st.items.find((i) => i.name === "Essen gehen");
    // First day of the server's current budget month (browser and server may disagree near midnight).
    await hass.callWS({ type: "haushaltsbuch/spending/add", item_id: budget.id, date: budget.budget_status.start, amount: 130 });
  });
  await tab("timeline")();
  await tab("dashboard")();
}, "Ausgleichen mit");
await step("Budget ausgleichen", click('[data-action="budget-cover"]'), "umgebucht");
await step("Ausgleich rückgängig", click('[data-action="toast-undo"]'), "Ausgleichen mit");
await step("Posten löschen", async () => {
  await tab("items")();
  await panel.locator('[data-action="edit-item"]', { hasText: "Strom Garage" }).first().click();
  await click('[data-action="delete-item"]')();
  await page.waitForTimeout(1200);
}, "gelöscht");
await step("Löschen rückgängig", async () => {
  await click('[data-action="toast-undo"]')();
  await page.waitForTimeout(1200);
}, "Strom Garage");
await step("Mehr", tab("households"), "Sicherungen");
await step("Assistent unter Mehr", click('[data-action="setup-open"]'), "Dein Gehalt");
await step("Assistent schließen", click('[data-action="setup-close"]'));
await step("Haushalt anlegen", click('[data-action="new-household"]')); await close();
await step("Statistik leer", tab("stats"));
await step("CSV-Import öffnen", async () => {
  await tab("items")();
  await panel.locator('input[data-change="import-file"]').setInputFiles(SAMPLE);
  await page.waitForTimeout(2500);
}, "316 Umsätze");
await step("CSV-Import übernehmen", async () => {
  await panel.locator('form button[type="submit"]').last().click();
  await page.waitForTimeout(3000);
});
await close();
await step("Statistik mit Umsätzen", tab("stats"), "Gespeichert sind 316 Umsätze");
await step("Statistik Jahr", click('[data-action="stats-period"] >> nth=1'));
await step("Statistik Auswertungen", click('[data-action="stats-tab"] >> nth=-1'));
await step("Statistik im Gehaltsmonat", async () => {
  await page.evaluate(async () => {
    const hass = document.querySelector("home-assistant").hass;
    const st = await hass.callWS({ type: "haushaltsbuch/state" });
    await hass.callWS({ type: "haushaltsbuch/settings", settings: { salary_item_id: st.items.find((i) => i.name === "Gehalt").id } });
  });
  await page.reload();
  await panel.waitFor();
  await page.waitForTimeout(2000);
  await tab("stats")();
  await click('[data-action="stats-tab"][data-tab="numbers"]')();
  await click('[data-action="stats-period"][data-period="month"]')();
}, "29.10. BIS 04.11."); // the label is shown in capitals
await step("Kategorie-Regeln", async () => {
  await tab("households")();
  await click('[data-action="view"][data-view="rules"]')();
}, "Noch keine Regel");
await step("Regel mit Vorschau", async () => {
  await click('[data-action="rule-new"]')();
  await panel.locator('form[data-form="rule"] input[name="text"]').fill("tankstelle");
}, "33 Umsätze");
await step("Regel ganze Wörter", async () => {
  await panel.locator('form[data-form="rule"] input[name="text"]').fill("tank");
  await panel.locator('form[data-form="rule"] input[name="words"]').check();
}, "fallen durch");
await step("Regel speichern", async () => {
  await panel.locator('form[data-form="rule"] input[name="words"]').uncheck();
  await panel.locator('form[data-form="rule"] input[name="text"]').fill("tankstelle");
  await panel.locator('form[data-form="rule"] input[name="category"]').fill("Fahrzeug");
  await panel.locator('form[data-form="rule"] button[type="submit"]').click();
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "haushaltsbuch/state" }));
  assert.deepEqual(st.user.settings.category_rules.map((r) => [r.text, r.category]), [["tankstelle", "Fahrzeug"]]);
}, "33 Umsätze");
await step("Regel in der Statistik", async () => {
  await tab("stats")();
  await click('[data-action="stats-tab"][data-tab="numbers"]')();
  await click('[data-action="stats-period"][data-period="all"]')();
}, "Fahrzeug");
await step("Zuordnen mit Regel", async () => {
  await click('[data-action="stats-period"][data-period="month"]')();
  await click('[data-action="ledger-assign"]')();
}, "Regel: Empfänger enthält"); await close();
await step("Zeitleiste danach", tab("timeline"), "Strom");

// ---------------------------------------------------------------------- demo
await step("Demo starten", async () => {
  await tab("households")();
  await click('[data-action="demo-start"]')();
  await page.waitForTimeout(1500);
}, "Beispieldaten");
await step("Demo Zeitleiste", tab("timeline"), "Miete");
await step("Demo Statistik", tab("stats"), "Gespeichert sind");
await step("Demo Übersicht", tab("dashboard"), "Lebensmittel");
await step("Demo ändert echte Daten nicht", async () => {
  const real = await page.evaluate(() => document.querySelector("home-assistant").hass.callWS({ type: "haushaltsbuch/state" }));
  assert.ok(!real.items.some((i) => i.name === "Miete"), "no demo entry in the real data");
  assert.ok(real.items.some((i) => i.name === "Strom Garage"), "real entries still there");
});
await step("Demo nach Neuladen", async () => {
  await page.reload();
  await panel.waitFor();
  await page.waitForTimeout(2000);
}, "Beispieldaten");
await step("Demo beenden fragt", click('[data-action="demo-exit"]'), "Demo beenden?");
await step("Demo beendet", async () => {
  await click('[data-action="demo-stop"]:not([data-then])')();
  await page.waitForTimeout(1500);
  assert.ok(!(await text()).includes("Beispieldaten"), "demo band gone");
}, "Strom");

await browser.close();
// The CSV import makes a backup first; it must be there.
const backups = `${process.env.HA_CONFIG}/haushaltsbuch_backups`;
if (process.env.HA_CONFIG && !(existsSync(backups) && readdirSync(backups).some((f) => f.endsWith("-csv_import.json")))) failed.push("no backup before the CSV import");

const problems = [...wizard, ...failed, ...errors];
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("\nBrowser smoke test passed.");
