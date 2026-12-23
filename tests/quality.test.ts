import assert from "node:assert/strict";
import test from "node:test";
import { cleanTable } from "../src/clean.ts";
import { reportHtml, reportJson, reportMarkdown } from "../src/export.ts";
import { nullTokenSet } from "../src/infer.ts";
import { findOutliers, qualityReport } from "../src/quality.ts";
import { sampleTable } from "../src/sample.ts";

test("quality improves after cleaning sample", () => {
  const result = cleanTable(sampleTable());
  assert.ok(result.qualityAfter.score > result.qualityBefore.score);
  assert.equal(result.qualityBefore.duplicateRows, 2);
  assert.equal(result.qualityAfter.duplicateRows, 0);
});

test("clean table scores near 100", () => {
  const table = {
    headers: ["a", "b"],
    rows: Array.from({ length: 20 }, (_, i) => [String(i), `name${i}`]),
  };
  const report = qualityReport(table, nullTokenSet());
  assert.ok(report.score >= 99);
});

test("outlier needs both fence and robust z", () => {
  const table = {
    headers: ["x"],
    rows: ["10", "11", "12", "13", "14", "15", "16", "17", "30"].map((v) => [v]),
  };
  const flags = findOutliers(
    table,
    [{ header: "x", type: "integer" }],
    nullTokenSet(),
  );
  assert.equal(flags.length, 1);
  assert.equal(flags[0].value, 30);
});

test("small columns are not judged for outliers", () => {
  const table = { headers: ["x"], rows: [["1"], ["2"], ["1000"]] };
  const flags = findOutliers(
    table,
    [{ header: "x", type: "integer" }],
    nullTokenSet(),
  );
  assert.equal(flags.length, 0);
});

test("reports render in three formats", () => {
  const result = cleanTable(sampleTable());
  assert.ok(reportMarkdown(result).includes("Transformation plan"));
  assert.ok(reportHtml(result).includes("<table>"));
  const parsed = JSON.parse(reportJson(result));
  assert.equal(parsed.profiles.length, 7);
});

test("html report escapes header text", () => {
  const result = cleanTable({
    headers: ["<script>"],
    rows: [["1"], ["2"], ["3"], ["4"], ["5"]],
  });
  const html = reportHtml(result);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});
