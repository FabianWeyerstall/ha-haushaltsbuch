// Kategorie-Regeln: matching, their place in the statistics (after what was
// decided by hand, before the bank's category) and in the CSV import.
import { test } from "node:test";
import assert from "node:assert/strict";

const FRONTEND = new URL("../../custom_components/haushaltsbuch/frontend/", import.meta.url);
const { ruleMatches, findRule, ruleWord } = await import(new URL("rules.js", FRONTEND));
const { StatsView } = await import(new URL("view-stats.js", FRONTEND));
const { analyzeBank } = await import(new URL("bank-import.js", FRONTEND));
const { setLanguage } = await import(new URL("format.js", FRONTEND));
setLanguage("de");

test("contains, whole words and fields", () => {
  const dm = { field: "name", text: "dm", words: false, category: "Drogerie" };
  assert.ok(ruleMatches(dm, "DM Drogerie Markt", ""));
  assert.ok(ruleMatches(dm, "Admiral Versicherung", ""), "plain contains");
  assert.ok(!ruleMatches({ ...dm, words: true }, "Admiral Versicherung", ""), "whole words only");
  assert.ok(ruleMatches({ ...dm, words: true }, "DM-Drogerie 1234", ""));
  assert.ok(!ruleMatches(dm, "Kiosk", "dm"), "name only");
  assert.ok(ruleMatches({ ...dm, field: "purpose" }, "Kiosk", "dm"));
  assert.ok(ruleMatches({ ...dm, field: "any" }, "Kiosk", "dm"));
  assert.ok(ruleMatches({ field: "name", text: "c++ (shop)", category: "x" }, "C++ (Shop) Berlin", ""), "special characters are plain text");
  assert.ok(!ruleMatches({ field: "name", text: "", category: "x" }, "anything", ""));
  assert.ok(ruleMatches({ field: "name", text: "rewe markt", category: "x" }, "REWE  Markt GmbH", ""), "any spaces");
});

test("the first matching rule wins", () => {
  const rules = [
    { id: "a", field: "name", text: "aral", category: "Tanken" },
    { id: "b", field: "any", text: "tankstelle", category: "Auto" },
  ];
  assert.equal(findRule(rules, "Aral Tankstelle", "").id, "a");
  assert.equal(findRule(rules, "Tankstelle am Ring", "").id, "b");
  assert.equal(findRule(rules, "Kiosk", ""), null);
  assert.equal(ruleWord("REWE Markt GmbH Filiale 4711"), "rewe");
});

function stats(rows, settings) {
  const p = Object.create(StatsView.prototype);
  p._state = {
    items: [
      { id: "essen", name: "Lebensmittel", category: "Lebensmittel", direction: "expense", schedule: { frequency: "budget" } },
      { id: "miete", name: "Miete", category: "Wohnen", direction: "expense" },
    ],
    user: { settings },
  };
  p._ledger = { rows };
  p._bankHistory = { miete: { booked: [["2026-10-01", 950]], bank_keys: [] }, essen: { spendings: [], bank_keys: [] } };
  return p;
}

test("statistics: by hand > remembered > rules > bank", () => {
  const rows = [
    ["2026-10-03", -20, "Bäckerei Korn", "Lebenshaltung", "Sonstiges", "DE1", ""],
    ["2026-10-04", -30, "Bäckerei Korn", "Lebenshaltung", "Sonstiges", "DE1", ""],
    ["2026-10-01", -950, "Hausverwaltung Bäcker", "Wohnen", "Miete", "DE1", ""],
    ["2026-10-05", -12, "Apotheke am Markt", "Gesundheit", "", "DE1", ""],
    ["2026-10-06", -8, "Kiosk", "Freizeit", "", "DE1", ""],
  ];
  const settings = {
    stats_categories: { "r:2026-10-04|30.00|bäckerei korn": "Geschenke" },
    category_rules: [
      { id: "1", field: "name", text: "bäcker", item_id: "essen" },
      { id: "2", field: "any", text: "apotheke", category: "Gesundheit & Pflege" },
    ],
  };
  const of = stats(rows, settings)._statsCategories();
  assert.deepEqual([of(rows[0]).main, of(rows[0]).sub], ["Lebensmittel", "Lebensmittel"], "rule to a budget");
  assert.ok(of(rows[0]).rule);
  assert.equal(of(rows[1]).main, "Geschenke", "picked by hand wins");
  assert.equal(of(rows[2]).main, "Wohnen", "assigned booking wins over the rule");
  assert.equal(of(rows[2]).sub, "Miete");
  assert.equal(of(rows[3]).main, "Gesundheit & Pflege", "rule to a category");
  assert.equal(of(rows[4]).main, "Freizeit", "no rule: bank category");
});

test("CSV import: a rule to a budget adds the payments as spendings", () => {
  const budget = { id: "essen", name: "Lebensmittel", category: "Lebensmittel", direction: "expense", amount: 400, start_date: "2026-01-01", schedule: { frequency: "budget" } };
  const bookings = [
    { date: "2026-10-03", amount: -21.5, name: "Bäckerei Korn", purpose: "", category: "", main: "", text: "", mandate: "", creditor: "", account: "DE1", counter: "" },
    { date: "2026-10-10", amount: -18.2, name: "Bäckerei Korn Filiale 2", purpose: "", category: "", main: "", text: "", mandate: "", creditor: "", account: "DE1", counter: "" },
    { date: "2026-10-12", amount: -9.9, name: "Kiosk", purpose: "", category: "", main: "", text: "", mandate: "", creditor: "", account: "DE1", counter: "" },
  ];
  const without = analyzeBank(bookings.map((b) => ({ ...b })), [budget], {}, []);
  assert.ok(!without.matches.some((m) => m.key === "s:essen"), "no rule, no budget match");
  const rules = [{ id: "1", field: "name", text: "bäckerei", item_id: "essen" }];
  const withRule = analyzeBank(bookings.map((b) => ({ ...b })), [budget], {}, [], rules);
  const m = withRule.matches.find((x) => x.key === "s:essen");
  assert.ok(m, "budget match");
  assert.deepEqual(m.spendings.map((s) => s.amount).sort(), [18.2, 21.5]);
});
