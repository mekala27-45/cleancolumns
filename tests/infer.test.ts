import assert from "node:assert/strict";
import test from "node:test";
import {
  inferColumn,
  normalizeText,
  nullTokenSet,
  parseCurrency,
  parseDate,
  parseNumber,
  parsePercent,
} from "../src/infer.ts";

const nulls = nullTokenSet();

test("numbers with commas parentheses and signs", () => {
  assert.equal(parseNumber("1,234.50"), 1234.5);
  assert.equal(parseNumber("(2,000)"), -2000);
  assert.equal(parseNumber("+42"), 42);
  assert.equal(parseNumber("12a"), null);
  assert.equal(parseNumber("1,23"), null);
});

test("currency symbols codes and parentheses", () => {
  assert.deepEqual(parseCurrency("$1,200.00"), { amount: 1200, code: "USD" });
  assert.deepEqual(parseCurrency("85 EUR"), { amount: 85, code: "EUR" });
  assert.deepEqual(parseCurrency("($50)"), { amount: -50, code: "USD" });
  assert.equal(parseCurrency("50"), null);
});

test("percent to fraction", () => {
  assert.equal(parsePercent("12.5%"), 0.125);
  assert.equal(parsePercent("-3%"), -0.03);
  assert.equal(parsePercent("12"), null);
});

test("date spellings to ISO", () => {
  assert.equal(parseDate("2026-02-13"), "2026-02-13");
  assert.equal(parseDate("13/02/2026"), "2026-02-13");
  assert.equal(parseDate("13-Feb-2026"), "2026-02-13");
  assert.equal(parseDate("Feb 13, 2026"), "2026-02-13");
  assert.equal(parseDate("2026/02/13"), "2026-02-13");
  assert.equal(parseDate("2026-02-30"), null);
});

test("ambiguous slash date needs order", () => {
  assert.equal(parseDate("03/04/2026"), "ambiguous");
  assert.equal(parseDate("03/04/2026", "DMY"), "2026-04-03");
  assert.equal(parseDate("03/04/2026", "MDY"), "2026-03-04");
  assert.equal(parseDate("04/04/2026"), "2026-04-04");
});

test("unicode and whitespace normalization", () => {
  assert.equal(normalizeText("  New York "), "New York");
  assert.equal(normalizeText("“quoted”"), '"quoted"');
  assert.equal(normalizeText("a​b"), "ab");
});

test("inference picks types at 80 percent share", () => {
  const profile = inferColumn(
    "paid",
    ["Yes", "No", "TRUE", "false", "maybe"],
    nulls,
  );
  assert.equal(profile.type, "boolean");
  assert.equal(profile.inconsistent, 1);
});

test("mixed column falls back to text", () => {
  const profile = inferColumn("misc", ["1", "two", "3", "four", "5"], nulls);
  assert.equal(profile.type, "text");
});

test("integer widens to number with decimals", () => {
  const profile = inferColumn("x", ["1", "2.5", "3", "4", "5"], nulls);
  assert.equal(profile.type, "number");
});

test("null tokens excluded from inference", () => {
  const profile = inferColumn("x", ["N/A", "null", "5", "6", "7"], nulls);
  assert.equal(profile.type, "integer");
  assert.equal(profile.nulls, 2);
});
