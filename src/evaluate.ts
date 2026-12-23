import { cleanTable, undoClean } from "./clean.ts";
import { parseDelimited, toDelimited } from "./parse.ts";
import { sampleTable } from "./sample.ts";
import { Refusal, type Table } from "./types.ts";

export interface EvalCase {
  name: string;
  pass: boolean;
  detail: string;
}

function equal(a: Table, b: Table): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Labeled gates over planted defects with exact expected outcomes. */
export function runEvaluation(): EvalCase[] {
  const cases: EvalCase[] = [];
  const check = (name: string, pass: boolean, detail: string) =>
    cases.push({ name, pass, detail });

  const sample = sampleTable();
  const result = cleanTable(sample);
  const typeOf = (h: string) =>
    result.profiles.find((p) => p.header === h)?.type;
  check(
    "type inference exact",
    typeOf("order_id") === "integer" &&
      typeOf("amount") === "currency" &&
      typeOf("discount") === "percent" &&
      typeOf("paid") === "boolean" &&
      typeOf("ordered_on") === "date" &&
      typeOf("city") === "text",
    result.profiles.map((p) => `${p.header}:${p.type}`).join(" "),
  );
  check(
    "duplicates removed exact",
    result.removedRows.length === 2 &&
      result.table.rows.length === sample.rows.length - 2,
    `removed ${result.removedRows.length}`,
  );
  check(
    "outlier flagged exact",
    result.outliers.length === 1 &&
      result.outliers[0].header === "amount" &&
      result.outliers[0].value === 9999,
    JSON.stringify(result.outliers.map((o) => [o.header, o.value])),
  );
  check(
    "undo restores input exactly",
    equal(undoClean(result), sample),
    `${result.changes.length} cell changes reversed`,
  );
  check(
    "quality improves",
    result.qualityAfter.score > result.qualityBefore.score,
    `${result.qualityBefore.score} to ${result.qualityAfter.score}`,
  );
  const cityValues = new Set(result.table.rows.map((r) => r[1]));
  check(
    "city case variants collapsed",
    [...cityValues].every((v) => v === "New York" || v === "Austin"),
    [...cityValues].join(", "),
  );
  const discounts = result.table.rows.map((r) => r[3]);
  check(
    "percent and null tokens canonical",
    discounts.every((v) => v === "" || /^\d+(\.\d+)?$/.test(v)),
    discounts.slice(0, 5).join(", "),
  );
  const dates = result.table.rows.map((r) => r[5]);
  check(
    "dates ISO canonical",
    dates.every((v) => /^\d{4}-\d{2}-\d{2}$/.test(v)),
    dates.slice(0, 3).join(", "),
  );
  const paid = result.table.rows.map((r) => r[4]);
  check(
    "boolean canonical, inconsistent cell untouched",
    paid.filter((v) => v === "maybe").length === 1 &&
      paid.every((v) => ["true", "false", "maybe"].includes(v)),
    paid.slice(0, 5).join(", "),
  );

  // Ambiguous slash dates refuse without an order, clean with one.
  const ambiguous: Table = {
    headers: ["when", "value"],
    rows: [
      ["03/04/2026", "1"],
      ["05/06/2026", "2"],
      ["07/08/2026", "3"],
      ["09/10/2026", "4"],
    ],
  };
  let refused = false;
  try {
    cleanTable(ambiguous);
  } catch (error) {
    refused = error instanceof Refusal;
  }
  const ordered = cleanTable(ambiguous, { dateOrder: "DMY" });
  check(
    "ambiguous dates refuse, then resolve with order",
    refused && ordered.table.rows[0][0] === "2026-04-03",
    ordered.table.rows[0][0],
  );

  // Destructive outlier action refuses without confirmation.
  let destructiveRefused = false;
  try {
    cleanTable(sample, { outlier: "drop" });
  } catch (error) {
    destructiveRefused = error instanceof Refusal;
  }
  const dropped = cleanTable(sample, {
    outlier: "drop",
    confirmDestructive: true,
  });
  check(
    "destructive drop gated, then exact",
    destructiveRefused &&
      dropped.removedRows.length === 3 &&
      equal(undoClean(dropped), sample),
    `removed ${dropped.removedRows.length} with undo exact`,
  );

  // Ragged input and duplicate headers refuse with all problems listed.
  let problems = 0;
  try {
    parseDelimited("a,a,b\n1,2\n3,4,5,6\n");
  } catch (error) {
    problems = error instanceof Refusal ? error.problems.length : 0;
  }
  check("invalid input refusal lists problems", problems >= 3, `${problems} problems`);

  // TSV round trip through parse and write.
  const tsv = toDelimited(sample, "\t");
  const reparsed = parseDelimited(tsv);
  check("tsv round trip exact", equal(reparsed, sample), `${reparsed.rows.length} rows`);

  // Idempotence: cleaning cleaned output changes nothing.
  const second = cleanTable(result.table);
  check(
    "cleaning is idempotent",
    second.changes.length === 0 && second.removedRows.length === 0,
    `${second.changes.length} changes on second pass`,
  );

  return cases;
}
