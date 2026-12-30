/* Haushaltsbuch panel – Kategorie-Regeln: „Empfänger/Zweck enthält … → Kategorie, Budget oder Posten“.
 * Plain helpers without the panel, so the CSV import and the tests can use them too.
 *
 * A rule: { id, field: "name" | "purpose" | "any", text, words, category } or
 * { id, field, text, words, item_id }. The first rule that matches wins. What the
 * user decided by hand (a single transaction, a remembered payee) always comes
 * before the rules, and the rules come before the bank's own category.
 */

const RULE_FIELDS = ["name", "purpose", "any"];
const compiled = new Map();

/** The rule as a regular expression; „nur ganze Wörter“ needs a non-letter around it. */
function ruleRegex(rule) {
  const key = `${rule.words ? 1 : 0}|${rule.text}`;
  if (!compiled.has(key)) {
    const text = String(rule.text || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    let re = null;
    if (text) {
      try {
        re = new RegExp(rule.words ? `(?<![\\p{L}\\p{N}])${text}(?![\\p{L}\\p{N}])` : text, "iu");
      } catch (err) {
        re = null;
      }
    }
    if (compiled.size > 500) compiled.clear();
    compiled.set(key, re);
  }
  return compiled.get(key);
}

/** Whether a transaction (payee, purpose) fits the rule. */
function ruleMatches(rule, name, purpose) {
  const re = ruleRegex(rule);
  if (!re) return false;
  const field = rule.field || "name";
  if (field !== "purpose" && re.test(String(name || ""))) return true;
  return field !== "name" && re.test(String(purpose || ""));
}

/** The first rule that fits, or null. */
function findRule(rules, name, purpose) {
  for (const rule of rules || []) if (ruleMatches(rule, name, purpose)) return rule;
  return null;
}

/** A short word to suggest for a new rule from a payee, e.g. "REWE Markt GmbH 4711" → "rewe". */
function ruleWord(name) {
  const words = String(name || "").toLowerCase().replace(/[^a-zäöüß0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !/^\d+$/.test(w));
  return words[0] || "";
}

export { RULE_FIELDS, ruleRegex, ruleMatches, findRule, ruleWord };
