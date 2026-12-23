import assert from "node:assert/strict";
import test from "node:test";
import { parseDelimited, sniffDelimiter, toDelimited } from "../src/parse.ts";
import { Refusal } from "../src/types.ts";

test("parses quoted commas and escaped quotes", () => {
  const table = parseDelimited('name,note\n"Smith, Ann","said ""hi"""\n');
  assert.deepEqual(table.rows, [["Smith, Ann", 'said "hi"']]);
});

test("parses embedded newline in quoted field", () => {
  const table = parseDelimited('a,b\n"line1\nline2",2\n');
  assert.equal(table.rows[0][0], "line1\nline2");
});

test("sniffs tab semicolon and pipe", () => {
  assert.equal(sniffDelimiter("a\tb\tc\n1\t2\t3"), "\t");
  assert.equal(sniffDelimiter("a;b;c\n1;2;3"), ";");
  assert.equal(sniffDelimiter("a|b|c\n1|2|3"), "|");
  assert.equal(parseDelimited("a\tb\n1\t2").rows[0][1], "2");
});

test("ragged rows refuse with line numbers", () => {
  assert.throws(
    () => parseDelimited("a,b\n1\n2,3,4\n"),
    (e: unknown) =>
      e instanceof Refusal && e.problems.length === 2,
  );
});

test("duplicate and empty headers refuse together", () => {
  assert.throws(
    () => parseDelimited("a,A,\n1,2,3\n"),
    (e: unknown) => e instanceof Refusal && e.problems.length === 2,
  );
});

test("empty input and unterminated quote refuse", () => {
  assert.throws(() => parseDelimited(""), Refusal);
  assert.throws(() => parseDelimited('a,b\n"open,2\n'), Refusal);
});

test("round trip preserves tricky cells", () => {
  const table = {
    headers: ["a", "b"],
    rows: [["x,y", 'q"q'], ["multi\nline", " plain "]],
  };
  assert.deepEqual(parseDelimited(toDelimited(table)), table);
});

test("crlf line endings parse", () => {
  const table = parseDelimited("a,b\r\n1,2\r\n3,4\r\n");
  assert.equal(table.rows.length, 2);
});
