import {
  inferTable,
  isNullToken,
  normalizeText,
  nullTokenSet,
  parseBoolean,
  parseCurrency,
  parseDate,
  parseNumber,
  parsePercent,
} from "./infer.ts";
import { findOutliers, numericValue, qualityReport } from "./quality.ts";
import {
  Refusal,
  type CellChange,
  type CleanConfig,
  type CleanResult,
  type ColumnProfile,
  type RemovedRow,
  type Table,
  type TransformStep,
} from "./types.ts";

function formatNumber(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1e10) / 1e10);
}

/**
 * Canonical form for one cell under its column type. Returns the value
 * and the rule that produced it, or null when the cell already matches.
 * Cells that do not parse under the column type are left untouched and
 * stay visible in the quality report instead of being guessed at.
 */
function canonicalCell(
  raw: string,
  profile: ColumnProfile,
  config: CleanConfig,
  nulls: Set<string>,
): { value: string; rule: string } | null {
  const normalized = normalizeText(raw);
  if (isNullToken(normalized, nulls)) {
    return raw === ""
      ? null
      : { value: "", rule: "null-token" };
  }
  let value = normalized;
  let rule = "whitespace-unicode";
  switch (profile.type) {
    case "integer":
    case "number": {
      const n = parseNumber(normalized);
      if (n !== null) {
        value = formatNumber(n);
        rule = "number-format";
      }
      break;
    }
    case "currency": {
      const parsed = parseCurrency(normalized);
      if (parsed) {
        value = formatNumber(parsed.amount);
        rule = "currency-to-number";
      }
      break;
    }
    case "percent": {
      const parsed = parsePercent(normalized);
      if (parsed !== null) {
        value = formatNumber(parsed);
        rule = "percent-to-fraction";
      }
      break;
    }
    case "boolean": {
      const parsed = parseBoolean(normalized);
      if (parsed !== null) {
        value = parsed ? "true" : "false";
        rule = "boolean-format";
      }
      break;
    }
    case "date": {
      const parsed = parseDate(normalized, config.dateOrder);
      if (parsed !== null && parsed !== "ambiguous") {
        value = parsed;
        rule = "date-to-iso";
      }
      break;
    }
    case "text": {
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
        value = normalized.toLowerCase();
        rule = "email-lowercase";
      }
      break;
    }
  }
  return value === raw ? null : { value, rule };
}

/**
 * Category case repair. In a low cardinality text column, variants that
 * differ only by case collapse to the most frequent written form, so
 * "new york" and "NEW YORK" become the form the data mostly uses.
 */
function caseCanonicalForms(
  table: Table,
  profiles: ColumnProfile[],
  nulls: Set<string>,
): Map<string, string>[] {
  return profiles.map((profile, col) => {
    const forms = new Map<string, string>();
    if (profile.type !== "text") return forms;
    const variants = new Map<string, Map<string, number>>();
    for (const row of table.rows) {
      const value = normalizeText(row[col]);
      if (isNullToken(value, nulls)) continue;
      const key = value.toLowerCase();
      if (!variants.has(key)) variants.set(key, new Map());
      const counts = variants.get(key)!;
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    if (variants.size > 20) return forms;
    for (const [key, counts] of variants) {
      if (counts.size < 2) continue;
      const winner = [...counts.entries()].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0][0];
      forms.set(key, winner);
    }
    return forms;
  });
}

/**
 * Clean a table with a full transformation plan and per cell provenance.
 * Refuses ambiguous slash dates without a date order, and destructive
 * outlier actions without explicit confirmation. Nothing is guessed:
 * cells that do not parse under the inferred type stay as written.
 */
export function cleanTable(table: Table, config: CleanConfig = {}): CleanResult {
  const nulls = nullTokenSet(config.nullTokens);
  const inferred = inferTable(table, nulls, config.dateOrder);
  const problems: string[] = [];
  for (const profile of inferred) {
    if (profile.ambiguousDates > 0 && !config.dateOrder) {
      problems.push(
        `column "${profile.header}" has ${profile.ambiguousDates} ambiguous slash dates; set dateOrder to DMY or MDY`,
      );
    }
  }
  const outlierAction = config.outlier ?? "flag";
  if (outlierAction !== "flag" && !config.confirmDestructive) {
    problems.push(
      `outlier action "${outlierAction}" is destructive; set confirmDestructive to proceed`,
    );
  }
  if (problems.length > 0) throw new Refusal(problems);

  const profiles: ColumnProfile[] = inferred.map(
    ({ ambiguousDates: _ignored, ...rest }) => {
      const forced = config.forceTypes?.[rest.header];
      return forced ? { ...rest, type: forced } : rest;
    },
  );
  const qualityBefore = qualityReport(table, nulls, config.dateOrder);
  const caseForms = caseCanonicalForms(table, profiles, nulls);

  const changes: CellChange[] = [];
  const cleanedRows = table.rows.map((row, r) =>
    row.map((raw, col) => {
      const profile = profiles[col];
      let result = canonicalCell(raw, profile, config, nulls);
      let value = result ? result.value : raw;
      let rule = result?.rule ?? "";
      const caseForm = caseForms[col].get(normalizeText(value).toLowerCase());
      if (caseForm && caseForm !== value) {
        value = caseForm;
        rule = "category-case";
      }
      if (value !== raw) {
        changes.push({
          row: r,
          column: col,
          header: profile.header,
          rule,
          before: raw,
          after: value,
        });
      }
      return value;
    }),
  );

  // Outliers are judged on cleaned values, then flagged, dropped, or
  // winsorized to the fence. Winsorize records a cell change so undo
  // restores the original value.
  let working: Table = { headers: table.headers, rows: cleanedRows };
  const outliers = findOutliers(working, profiles, nulls);
  const removedRows: RemovedRow[] = [];
  const removedIndexes = new Set<number>();
  if (outlierAction === "drop") {
    for (const flag of outliers) removedIndexes.add(flag.row);
    for (const index of [...removedIndexes].sort((a, b) => a - b)) {
      removedRows.push({
        index,
        reason: "outlier-drop",
        row: table.rows[index],
      });
    }
  } else if (outlierAction === "winsorize") {
    for (const flag of outliers) {
      const columnValues = working.rows
        .map((row) => numericValue(row[flag.column], profiles[flag.column].type))
        .filter((v): v is number => v !== null)
        .sort((a, b) => a - b);
      const q = (p: number) => {
        const pos = (columnValues.length - 1) * p;
        const base = Math.floor(pos);
        return (
          columnValues[base] +
          (columnValues[base + 1] - columnValues[base] || 0) * (pos - base)
        );
      };
      const iqr = q(0.75) - q(0.25);
      const fence =
        flag.value > q(0.75) ? q(0.75) + 1.5 * iqr : q(0.25) - 1.5 * iqr;
      const before = working.rows[flag.row][flag.column];
      const after = formatNumber(Math.round(fence * 100) / 100);
      working.rows[flag.row][flag.column] = after;
      changes.push({
        row: flag.row,
        column: flag.column,
        header: flag.header,
        rule: "outlier-winsorize",
        before,
        after,
      });
    }
  }

  // Exact duplicates after cleaning keep the first copy. Removed rows
  // keep their original text and index so undo is exact.
  if ((config.dedupe ?? "exact") === "exact") {
    const seen = new Map<string, number>();
    working.rows.forEach((row, index) => {
      if (removedIndexes.has(index)) return;
      const key = row.join("");
      if (seen.has(key)) {
        removedIndexes.add(index);
        removedRows.push({
          index,
          reason: `duplicate-of-row-${seen.get(key)}`,
          row: table.rows[index],
        });
      } else {
        seen.set(key, index);
      }
    });
  }
  removedRows.sort((a, b) => a.index - b.index);
  const finalRows = working.rows.filter((_, i) => !removedIndexes.has(i));
  const result: Table = { headers: table.headers, rows: finalRows };

  const planMap = new Map<string, TransformStep>();
  for (const change of changes) {
    const key = `${change.rule}|${change.header}`;
    const step = planMap.get(key) ?? {
      rule: change.rule,
      header: change.header,
      cells: 0,
      detail: "",
    };
    step.cells++;
    planMap.set(key, step);
  }
  const plan = [...planMap.values()].sort(
    (a, b) => b.cells - a.cells || a.rule.localeCompare(b.rule),
  );
  for (const step of plan) {
    const profile = profiles.find((p) => p.header === step.header);
    step.detail =
      step.rule === "currency-to-number" && profile?.currencyCode
        ? `amounts written as plain numbers, currency ${profile.currencyCode} recorded in the profile`
        : step.rule === "percent-to-fraction"
          ? "percents written as fractions, 12.5 percent becomes 0.125"
          : step.rule === "date-to-iso"
            ? "dates written as ISO year month day"
            : step.rule === "category-case"
              ? "case variants collapsed to the most frequent written form"
              : step.rule === "null-token"
                ? "null tokens written as empty cells"
                : "";
  }
  if (removedRows.length > 0) {
    plan.push({
      rule: "remove-rows",
      header: null,
      cells: removedRows.length,
      detail: removedRows
        .map((r) => `row ${r.index} ${r.reason}`)
        .join(", "),
    });
  }

  return {
    table: result,
    profiles,
    plan,
    changes,
    removedRows,
    outliers,
    qualityBefore,
    qualityAfter: qualityReport(result, nulls, config.dateOrder),
  };
}

/**
 * Undo a clean run exactly. Removed rows return to their original
 * indexes with original text, then every cell change reverses. The
 * result equals the input table cell for cell.
 */
export function undoClean(result: CleanResult): Table {
  const rows: (string[] | null)[] = result.table.rows.map((row) => [...row]);
  const removed = [...result.removedRows].sort((a, b) => a.index - b.index);
  for (const entry of removed) {
    rows.splice(entry.index, 0, [...entry.row]);
  }
  const restored = rows as string[][];
  // Reverse in exact reverse application order so a cell changed twice
  // (cleaned, then winsorized) walks back through both values.
  const changes = [...result.changes].reverse();
  for (const change of changes) {
    if (restored[change.row]) {
      restored[change.row][change.column] = change.before;
    }
  }
  return { headers: result.table.headers, rows: restored };
}
