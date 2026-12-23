import {
  inferTable,
  isNullToken,
  normalizeText,
  parseCurrency,
  parseNumber,
  parsePercent,
} from "./infer.ts";
import type {
  DateOrder,
  OutlierFlag,
  QualityReport,
  Table,
} from "./types.ts";

export function numericValue(
  value: string,
  type: string,
): number | null {
  if (type === "currency") {
    return parseCurrency(value)?.amount ?? parseNumber(value);
  }
  if (type === "percent") return parsePercent(value) ?? parseNumber(value);
  return parseNumber(value);
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return sorted[base] + (sorted[base + 1] - sorted[base] || 0) * rest;
}

/**
 * Outlier flags for numeric columns. A cell flags when it sits outside
 * the 1.5 IQR fence and its robust z score from median and MAD passes
 * 3.5. Both gates together keep heavy tailed columns from paging on
 * ordinary spread. Columns under 8 values are not judged.
 */
export function findOutliers(
  table: Table,
  profiles: { header: string; type: string }[],
  nulls: Set<string>,
): OutlierFlag[] {
  const flags: OutlierFlag[] = [];
  profiles.forEach((profile, col) => {
    if (!["integer", "number", "currency", "percent"].includes(profile.type)) {
      return;
    }
    const entries: { row: number; value: number }[] = [];
    table.rows.forEach((row, r) => {
      const raw = normalizeText(row[col]);
      if (isNullToken(raw, nulls)) return;
      const value = numericValue(raw, profile.type);
      if (value !== null) entries.push({ row: r, value });
    });
    if (entries.length < 8) return;
    const sorted = entries.map((e) => e.value).sort((a, b) => a - b);
    const q1 = quantile(sorted, 0.25);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const median = quantile(sorted, 0.5);
    const deviations = entries
      .map((e) => Math.abs(e.value - median))
      .sort((a, b) => a - b);
    const mad = quantile(deviations, 0.5);
    const low = q1 - 1.5 * iqr;
    const high = q3 + 1.5 * iqr;
    for (const entry of entries) {
      const outside = entry.value < low || entry.value > high;
      const robustZ =
        mad === 0
          ? entry.value === median
            ? 0
            : Infinity
          : (0.6745 * Math.abs(entry.value - median)) / mad;
      if (outside && robustZ > 3.5) {
        flags.push({
          row: entry.row,
          column: col,
          header: profile.header,
          value: entry.value,
          method: "iqr+mad",
          detail: `value ${entry.value} outside fence [${round(low)}, ${round(high)}], robust z ${round(robustZ)}`,
        });
      }
    }
  });
  return flags;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/**
 * Quality score from 0 to 100. Penalties scale with cell share so a
 * large clean table with a few defects still scores well, while a small
 * messy table drops fast. Weights: nulls 25, inconsistent type cells
 * 30, whitespace and unicode noise 10, duplicate rows 20, outliers 15.
 */
export function qualityReport(
  table: Table,
  nulls: Set<string>,
  order?: DateOrder,
): QualityReport {
  const profiles = inferTable(table, nulls, order);
  const cells = Math.max(1, table.rows.length * table.headers.length);
  let nullCells = 0;
  let whitespaceCells = 0;
  for (const row of table.rows) {
    for (const cell of row) {
      if (isNullToken(cell, nulls)) nullCells++;
      if (cell !== normalizeText(cell)) whitespaceCells++;
    }
  }
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const row of table.rows) {
    const key = row.map((c) => normalizeText(c).toLowerCase()).join("");
    if (seen.has(key)) duplicateRows++;
    seen.add(key);
  }
  const inconsistentCells = profiles.reduce(
    (sum, p) => sum + p.inconsistent,
    0,
  );
  const outliers = findOutliers(table, profiles, nulls);
  const rowShare = duplicateRows / Math.max(1, table.rows.length);
  const penalty =
    25 * (nullCells / cells) +
    30 * (inconsistentCells / cells) +
    10 * (whitespaceCells / cells) +
    20 * rowShare +
    15 * (outliers.length / cells);
  return {
    score: Math.max(0, Math.round((100 - penalty) * 10) / 10),
    rows: table.rows.length,
    columns: table.headers.length,
    nullCells,
    duplicateRows,
    inconsistentCells,
    whitespaceCells,
    outlierCells: outliers.length,
    perColumn: profiles.map(({ ambiguousDates: _ignored, ...rest }) => rest),
  };
}
