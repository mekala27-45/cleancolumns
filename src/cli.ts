import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cleanTable, undoClean } from "./clean.ts";
import { runEvaluation } from "./evaluate.ts";
import {
  cleanedCsv,
  provenanceJson,
  reportHtml,
  reportJson,
  reportMarkdown,
} from "./export.ts";
import { parseDelimited } from "./parse.ts";
import { sampleTable } from "./sample.ts";
import { Refusal, type CleanConfig, type CleanResult } from "./types.ts";

function printSummary(result: CleanResult): void {
  console.log(
    `quality ${result.qualityBefore.score} -> ${result.qualityAfter.score}`,
  );
  console.log(
    `rows ${result.qualityBefore.rows} -> ${result.qualityAfter.rows}, cell changes ${result.changes.length}, removed rows ${result.removedRows.length}, outlier flags ${result.outliers.length}`,
  );
  for (const p of result.profiles) {
    console.log(
      `  ${p.header}: ${p.type}${p.currencyCode ? ` (${p.currencyCode})` : ""} confidence ${p.confidence.toFixed(2)} nulls ${p.nulls} inconsistent ${p.inconsistent}`,
    );
  }
  for (const step of result.plan) {
    console.log(
      `  plan ${step.rule}${step.header ? ` on ${step.header}` : ""}: ${step.cells}`,
    );
  }
}

function demo(): void {
  const sample = sampleTable();
  const result = cleanTable(sample);
  printSummary(result);
  const restored = undoClean(result);
  console.log(
    `undo exact: ${JSON.stringify(restored) === JSON.stringify(sample)}`,
  );
  console.log("first cleaned rows:");
  for (const row of result.table.rows.slice(0, 3)) {
    console.log("  " + row.join(" | "));
  }
}

function evaluate(): number {
  const cases = runEvaluation();
  let failed = 0;
  for (const c of cases) {
    console.log(`${c.pass ? "pass" : "FAIL"} ${c.name} (${c.detail})`);
    if (!c.pass) failed++;
  }
  console.log(
    failed === 0
      ? `eval gates pass (${cases.length} of ${cases.length})`
      : `eval gates FAILED (${failed} of ${cases.length})`,
  );
  return failed === 0 ? 0 : 1;
}

function clean(args: string[]): number {
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("usage: clean <file.csv|file.tsv> [--out dir] [--date-order DMY|MDY] [--outlier flag|drop|winsorize] [--confirm-destructive] [--no-dedupe]");
    return 2;
  }
  const config: CleanConfig = {};
  const valueOf = (flag: string) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const order = valueOf("--date-order");
  if (order === "DMY" || order === "MDY") config.dateOrder = order;
  const outlier = valueOf("--outlier");
  if (outlier === "flag" || outlier === "drop" || outlier === "winsorize") {
    config.outlier = outlier;
  }
  if (args.includes("--confirm-destructive")) config.confirmDestructive = true;
  if (args.includes("--no-dedupe")) config.dedupe = "none";
  const table = parseDelimited(readFileSync(file, "utf8"));
  const result = cleanTable(table, config);
  printSummary(result);
  const out = valueOf("--out");
  if (out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "cleaned.csv"), cleanedCsv(result));
    writeFileSync(join(out, "report.md"), reportMarkdown(result));
    writeFileSync(join(out, "report.html"), reportHtml(result));
    writeFileSync(join(out, "report.json"), reportJson(result));
    writeFileSync(join(out, "provenance.json"), provenanceJson(result));
    console.log(`wrote cleaned.csv report.md report.html report.json provenance.json to ${out}`);
  }
  return 0;
}

const [command, ...rest] = process.argv.slice(2);
try {
  if (command === "demo") demo();
  else if (command === "eval") process.exitCode = evaluate();
  else if (command === "clean") process.exitCode = clean(rest);
  else {
    console.log("cleancolumns commands: demo, eval, clean <file> [--out dir]");
    process.exitCode = command ? 2 : 0;
  }
} catch (error) {
  if (error instanceof Refusal) {
    console.error("refused:");
    for (const problem of error.problems) console.error(`  - ${problem}`);
    process.exitCode = 2;
  } else {
    throw error;
  }
}
