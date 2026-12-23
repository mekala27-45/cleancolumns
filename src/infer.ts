import type { ColumnProfile, ColumnType, DateOrder, Table } from "./types.ts";

export const DEFAULT_NULL_TOKENS = [
  "",
  "null",
  "none",
  "n/a",
  "na",
  "nil",
  "-",
  "--",
  "?",
  "unknown",
  "missing",
  ".",
];

export function nullTokenSet(extra: string[] = []): Set<string> {
  return new Set(
    [...DEFAULT_NULL_TOKENS, ...extra].map((t) => t.trim().toLowerCase()),
  );
}

export function isNullToken(value: string, nulls: Set<string>): boolean {
  return nulls.has(value.trim().toLowerCase());
}

/** Whitespace and unicode normalization applied before any typing. */
export function normalizeText(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[​‌‍﻿]/g, "")
    .replace(/ /g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const NUMBER_RE =
  /^[+-]?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?([eE][+-]?\d+)?$/;
const PAREN_RE = /^\((\d{1,3}(,\d{3})+|\d+)(\.\d+)?\)$/;

export function parseNumber(raw: string): number | null {
  const value = raw.trim();
  const paren = PAREN_RE.exec(value);
  if (paren) return -Number(value.slice(1, -1).replaceAll(",", ""));
  if (!NUMBER_RE.test(value)) return null;
  const n = Number(value.replaceAll(",", ""));
  return Number.isFinite(n) ? n : null;
}

export function isIntegerText(raw: string): boolean {
  const n = parseNumber(raw);
  return n !== null && Number.isInteger(n) && !/[.eE]/.test(raw.trim());
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  "¥": "JPY",
};
const CURRENCY_CODES = ["USD", "EUR", "GBP", "INR", "JPY", "AUD", "CAD"];

export function parseCurrency(
  raw: string,
): { amount: number; code: string } | null {
  const value = raw.trim();
  for (const [symbol, code] of Object.entries(CURRENCY_SYMBOLS)) {
    if (value.startsWith(symbol)) {
      const amount = parseNumber(value.slice(symbol.length).trim());
      return amount === null ? null : { amount, code };
    }
    if (value.endsWith(symbol)) {
      const amount = parseNumber(value.slice(0, -symbol.length).trim());
      return amount === null ? null : { amount, code };
    }
  }
  for (const code of CURRENCY_CODES) {
    if (value.toUpperCase().startsWith(code)) {
      const amount = parseNumber(value.slice(code.length).trim());
      return amount === null ? null : { amount, code };
    }
    if (value.toUpperCase().endsWith(code)) {
      const amount = parseNumber(value.slice(0, -code.length).trim());
      return amount === null ? null : { amount, code };
    }
  }
  // Parenthesized currency, for example ($1,200).
  const paren = /^\(([$€£₹¥])(.+)\)$/.exec(value);
  if (paren) {
    const amount = parseNumber(paren[2]);
    return amount === null
      ? null
      : { amount: -amount, code: CURRENCY_SYMBOLS[paren[1]] };
  }
  return null;
}

export function parsePercent(raw: string): number | null {
  const value = raw.trim();
  if (!value.endsWith("%")) return null;
  const n = parseNumber(value.slice(0, -1).trim());
  return n === null ? null : n / 100;
}

const TRUE_WORDS = new Set(["true", "yes", "y", "t"]);
const FALSE_WORDS = new Set(["false", "no", "n", "f"]);

export function parseBoolean(raw: string): boolean | null {
  const value = raw.trim().toLowerCase();
  if (TRUE_WORDS.has(value)) return true;
  if (FALSE_WORDS.has(value)) return false;
  return null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

function iso(y: number, m: number, d: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Parse a date to ISO form. Slash dates like 03/04/2026 need an explicit
 * order unless one part is greater than 12. Returns "ambiguous" when both
 * readings are valid and differ and no order was given.
 */
export function parseDate(
  raw: string,
  order?: DateOrder,
): string | "ambiguous" | null {
  const value = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\d{1,2}:\d{2}(?::\d{2})?)?$/.exec(value);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? iso(y, mo, d) : null;
  }
  m = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(value);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? iso(y, mo, d) : null;
  }
  m = /^(\d{1,2})[- ]([A-Za-z]{3,9})[- ](\d{4})$/.exec(value);
  if (m && MONTHS[m[2].toLowerCase()]) {
    const [d, mo, y] = [Number(m[1]), MONTHS[m[2].toLowerCase()], Number(m[3])];
    return validDate(y, mo, d) ? iso(y, mo, d) : null;
  }
  m = /^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/.exec(value);
  if (m && MONTHS[m[1].toLowerCase()]) {
    const [mo, d, y] = [MONTHS[m[1].toLowerCase()], Number(m[2]), Number(m[3])];
    return validDate(y, mo, d) ? iso(y, mo, d) : null;
  }
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(value);
  if (m) {
    const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dmy = validDate(y, b, a) ? iso(y, b, a) : null;
    const mdy = validDate(y, a, b) ? iso(y, a, b) : null;
    if (dmy && mdy && dmy !== mdy) {
      if (!order) return "ambiguous";
      return order === "DMY" ? dmy : mdy;
    }
    return dmy ?? mdy;
  }
  return null;
}

export function parsesAs(
  value: string,
  type: ColumnType,
  order?: DateOrder,
): boolean {
  switch (type) {
    case "integer":
      return isIntegerText(value);
    case "number":
      return parseNumber(value) !== null;
    case "currency":
      return parseCurrency(value) !== null;
    case "percent":
      return parsePercent(value) !== null;
    case "boolean":
      return parseBoolean(value) !== null;
    case "date": {
      const parsed = parseDate(value, order);
      return parsed !== null && parsed !== "ambiguous";
    }
    case "text":
      return true;
  }
}

const TYPE_ORDER: ColumnType[] = [
  "boolean",
  "currency",
  "percent",
  "date",
  "integer",
  "number",
];

/**
 * Infer one column type. A type wins when at least 80 percent of non-null
 * cells parse as it. Integer widens to number when decimals appear.
 * Ambiguous slash dates count as date evidence and are reported through
 * the ambiguous flag so the caller can refuse without a date order.
 */
export function inferColumn(
  header: string,
  values: string[],
  nulls: Set<string>,
  order?: DateOrder,
): ColumnProfile & { ambiguousDates: number } {
  const nonNullValues = values
    .map((v) => normalizeText(v))
    .filter((v) => !isNullToken(v, nulls));
  const nonNull = nonNullValues.length;
  const distinct = new Set(nonNullValues.map((v) => v.toLowerCase())).size;
  let ambiguousDates = 0;
  let best: ColumnType = "text";
  let bestShare = 0;
  if (nonNull > 0) {
    for (const type of TYPE_ORDER) {
      let hits = 0;
      for (const value of nonNullValues) {
        if (type === "date") {
          const parsed = parseDate(value, order);
          if (parsed === "ambiguous") {
            hits++;
            ambiguousDates++;
          } else if (parsed !== null) hits++;
        } else if (parsesAs(value, type, order)) hits++;
      }
      const share = hits / nonNull;
      if (share > bestShare) {
        bestShare = share;
        best = type;
      }
    }
    if (bestShare < 0.8) {
      best = "text";
      bestShare = 1;
    }
  }
  let currencyCode: string | null = null;
  if (best === "currency") {
    const codes = new Map<string, number>();
    for (const value of nonNullValues) {
      const parsed = parseCurrency(value);
      if (parsed) codes.set(parsed.code, (codes.get(parsed.code) ?? 0) + 1);
    }
    currencyCode =
      [...codes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  }
  const inconsistent =
    best === "text"
      ? 0
      : nonNullValues.filter((v) => !parsesAs(v, best, order)).length;
  return {
    header,
    type: best,
    confidence: nonNull === 0 ? 1 : bestShare,
    nonNull,
    nulls: values.length - nonNull,
    distinct,
    inconsistent,
    currencyCode,
    ambiguousDates: best === "date" ? ambiguousDates : 0,
  };
}

export function inferTable(
  table: Table,
  nulls: Set<string>,
  order?: DateOrder,
): (ColumnProfile & { ambiguousDates: number })[] {
  return table.headers.map((header, col) =>
    inferColumn(header, table.rows.map((r) => r[col]), nulls, order),
  );
}
