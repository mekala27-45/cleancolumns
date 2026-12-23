import assert from "node:assert/strict";
import test from "node:test";
import { cleanTable, undoClean } from "../src/clean.ts";
import { sampleTable } from "../src/sample.ts";
import { Refusal, type Table } from "../src/types.ts";

test("sample cleans with exact counts", () => {
  const result = cleanTable(sampleTable());
  assert.equal(result.removedRows.length, 2);
  assert.equal(result.outliers.length, 1);
  assert.equal(result.table.rows.length, 24);
});

test("undo restores sample exactly", () => {
  const sample = sampleTable();
  assert.deepEqual(undoClean(cleanTable(sample)), sample);
});

test("undo exact with outlier drop confirmed", () => {
  const sample = sampleTable();
  const result = cleanTable(sample, {
    outlier: "drop",
    confirmDestructive: true,
  });
  assert.equal(result.removedRows.length, 3);
  assert.deepEqual(undoClean(result), sample);
});

test("winsorize caps outlier and undo restores", () => {
  const sample = sampleTable();
  const result = cleanTable(sample, {
    outlier: "winsorize",
    confirmDestructive: true,
  });
  const capped = Number(result.table.rows[5][2]);
  assert.ok(capped < 9999 && capped > 100);
  assert.deepEqual(undoClean(result), sample);
});

test("destructive actions refuse without confirmation", () => {
  assert.throws(() => cleanTable(sampleTable(), { outlier: "drop" }), Refusal);
  assert.throws(
    () => cleanTable(sampleTable(), { outlier: "winsorize" }),
    Refusal,
  );
});

test("ambiguous dates refuse without order", () => {
  const table: Table = {
    headers: ["when"],
    rows: [["03/04/2026"], ["05/06/2026"], ["07/08/2026"], ["09/10/2026"]],
  };
  assert.throws(() => cleanTable(table), Refusal);
  const result = cleanTable(table, { dateOrder: "MDY" });
  assert.equal(result.table.rows[0][0], "2026-03-04");
});

test("provenance carries before and after per cell", () => {
  const result = cleanTable(sampleTable());
  assert.ok(result.changes.length > 100);
  for (const change of result.changes) {
    assert.notEqual(change.before, change.after);
    assert.ok(change.rule.length > 0);
  }
});

test("inconsistent cells stay untouched", () => {
  const result = cleanTable(sampleTable());
  assert.equal(result.table.rows[9][4], "maybe");
});

test("dedupe can be turned off", () => {
  const result = cleanTable(sampleTable(), { dedupe: "none" });
  assert.equal(result.removedRows.length, 0);
  assert.equal(result.table.rows.length, 26);
});

test("forced type overrides inference", () => {
  const table: Table = {
    headers: ["code"],
    rows: [["001"], ["002"], ["003"], ["004"], ["005"]],
  };
  const inferred = cleanTable(table);
  assert.equal(inferred.table.rows[0][0], "1");
  const forced = cleanTable(table, { forceTypes: { code: "text" } });
  assert.equal(forced.table.rows[0][0], "001");
});

test("cleaning cleaned output is idempotent", () => {
  const once = cleanTable(sampleTable());
  const twice = cleanTable(once.table);
  assert.equal(twice.changes.length, 0);
  assert.equal(twice.removedRows.length, 0);
});

test("extra null tokens honored", () => {
  const table: Table = {
    headers: ["x"],
    rows: [["TBD"], ["5"], ["6"], ["7"], ["8"]],
  };
  const result = cleanTable(table, { nullTokens: ["TBD"] });
  assert.equal(result.table.rows[0][0], "");
  assert.equal(result.profiles[0].type, "integer");
});
