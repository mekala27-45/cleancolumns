import { Refusal, type Table } from "./types.ts";

/** Sniff comma, tab, semicolon, or pipe from the header line. */
export function sniffDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  let best = ",";
  let bestCount = -1;
  for (const candidate of [",", "\t", ";", "|"]) {
    let count = 0;
    let quoted = false;
    for (const ch of firstLine) {
      if (ch === '"') quoted = !quoted;
      else if (ch === candidate && !quoted) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = candidate;
    }
  }
  return best;
}

/**
 * Parse delimited text with quoted fields, escaped quotes, and embedded
 * newlines. Ragged rows, duplicate headers, and empty input are refused
 * with every problem listed at once.
 */
export function parseDelimited(text: string, delimiter?: string): Table {
  const delim = delimiter ?? sniffDelimiter(text);
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let quoted = false;
  let line = 1;
  const problems: string[] = [];
  const pushField = () => {
    record.push(field);
    field = "";
  };
  const pushRecord = () => {
    pushField();
    records.push(record);
    record = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else {
        if (ch === "\n") line++;
        field += ch;
      }
    } else if (ch === '"' && field === "") {
      quoted = true;
    } else if (ch === delim) {
      pushField();
    } else if (ch === "\r") {
      // handled with the following newline, or alone
      if (text[i + 1] !== "\n") {
        pushRecord();
        line++;
      }
    } else if (ch === "\n") {
      pushRecord();
      line++;
    } else {
      field += ch;
    }
  }
  if (quoted) problems.push(`unterminated quoted field near line ${line}`);
  if (field !== "" || record.length > 0) pushRecord();
  // Drop fully empty trailing records from a final newline.
  while (
    records.length > 0 &&
    records[records.length - 1].every((c) => c.trim() === "")
  ) {
    records.pop();
  }
  if (records.length === 0) {
    throw new Refusal(["input is empty"]);
  }
  const headers = records[0].map((h) => h.trim());
  if (headers.some((h) => h === "")) {
    problems.push("header row has an empty column name");
  }
  const seen = new Map<string, number>();
  headers.forEach((h, i) => {
    const key = h.toLowerCase();
    if (seen.has(key)) problems.push(`duplicate header "${h}"`);
    seen.set(key, i);
  });
  const rows = records.slice(1);
  rows.forEach((row, i) => {
    if (row.length !== headers.length) {
      problems.push(
        `row ${i + 2} has ${row.length} fields, expected ${headers.length}`,
      );
    }
  });
  if (problems.length > 0) throw new Refusal(problems);
  return { headers, rows };
}

function escapeField(value: string, delim: string): string {
  if (
    value.includes(delim) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r")
  ) {
    return '"' + value.replaceAll('"', '""') + '"';
  }
  return value;
}

export function toDelimited(table: Table, delimiter = ","): string {
  const lines = [table.headers, ...table.rows].map((row) =>
    row.map((c) => escapeField(c, delimiter)).join(delimiter),
  );
  return lines.join("\n") + "\n";
}
