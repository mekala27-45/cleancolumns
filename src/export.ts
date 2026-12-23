import { toDelimited } from "./parse.ts";
import type { CleanResult } from "./types.ts";

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function reportMarkdown(result: CleanResult): string {
  const lines: string[] = [];
  lines.push("# Cleaning report", "");
  lines.push(
    `Quality score ${result.qualityBefore.score} before, ${result.qualityAfter.score} after.`,
  );
  lines.push(
    `Rows ${result.qualityBefore.rows} before, ${result.qualityAfter.rows} after. Cell changes ${result.changes.length}. Removed rows ${result.removedRows.length}. Outlier flags ${result.outliers.length}.`,
    "",
  );
  lines.push("## Columns", "");
  lines.push("| Column | Type | Confidence | Nulls | Inconsistent |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const p of result.profiles) {
    lines.push(
      `| ${p.header} | ${p.type}${p.currencyCode ? ` (${p.currencyCode})` : ""} | ${p.confidence.toFixed(2)} | ${p.nulls} | ${p.inconsistent} |`,
    );
  }
  lines.push("", "## Transformation plan", "");
  for (const step of result.plan) {
    lines.push(
      `- ${step.rule}${step.header ? ` on ${step.header}` : ""}: ${step.cells} cells${step.detail ? `. ${step.detail}` : ""}`,
    );
  }
  if (result.outliers.length > 0) {
    lines.push("", "## Outlier flags", "");
    for (const flag of result.outliers) {
      lines.push(`- row ${flag.row} ${flag.header}: ${flag.detail}`);
    }
  }
  lines.push(
    "",
    "Every change carries before and after values in the provenance export, and undo restores the input table exactly.",
    "",
  );
  return lines.join("\n");
}

export function reportHtml(result: CleanResult): string {
  const rows = result.profiles
    .map(
      (p) =>
        `<tr><td>${esc(p.header)}</td><td>${esc(p.type)}</td><td>${p.confidence.toFixed(2)}</td><td>${p.nulls}</td><td>${p.inconsistent}</td></tr>`,
    )
    .join("\n");
  const plan = result.plan
    .map(
      (s) =>
        `<li>${esc(s.rule)}${s.header ? ` on ${esc(s.header)}` : ""}: ${s.cells} cells</li>`,
    )
    .join("\n");
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8">',
    "<title>Cleaning report</title></head><body>",
    "<h1>Cleaning report</h1>",
    `<p>Quality score ${result.qualityBefore.score} before, ${result.qualityAfter.score} after. Cell changes ${result.changes.length}. Removed rows ${result.removedRows.length}.</p>`,
    "<table><thead><tr><th>Column</th><th>Type</th><th>Confidence</th><th>Nulls</th><th>Inconsistent</th></tr></thead>",
    `<tbody>${rows}</tbody></table>`,
    `<h2>Transformation plan</h2><ul>${plan}</ul>`,
    "</body></html>",
    "",
  ].join("\n");
}

export function reportJson(result: CleanResult): string {
  return (
    JSON.stringify(
      {
        qualityBefore: result.qualityBefore,
        qualityAfter: result.qualityAfter,
        profiles: result.profiles,
        plan: result.plan,
        outliers: result.outliers,
        removedRows: result.removedRows.map((r) => ({
          index: r.index,
          reason: r.reason,
        })),
      },
      null,
      2,
    ) + "\n"
  );
}

export function provenanceJson(result: CleanResult): string {
  return (
    JSON.stringify(
      { changes: result.changes, removedRows: result.removedRows },
      null,
      2,
    ) + "\n"
  );
}

export function cleanedCsv(result: CleanResult): string {
  return toDelimited(result.table, ",");
}
