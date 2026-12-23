import type { Table } from "./types.ts";

/**
 * Messy orders export with planted defects: whitespace and unicode
 * noise, null tokens, mixed currency and percent formats, three date
 * spellings, boolean variants, city case variants, an exact duplicate
 * row, and one amount outlier. Dates use a day greater than 12 in slash
 * form so the column reads without a date order setting.
 */
export function sampleTable(): Table {
  const headers = [
    "order_id",
    "city",
    "amount",
    "discount",
    "paid",
    "ordered_on",
    "email",
  ];
  const cities = [
    "New York", "New York", "new york", "Austin",
    "New York", "Austin", "NEW YORK", "austin",
  ];
  const rows: string[][] = [];
  for (let i = 0; i < 24; i++) {
    const amount = 40 + ((i * 37) % 160);
    const amountText =
      i % 4 === 0
        ? `$${amount}.00`
        : i % 4 === 1
          ? `${amount} USD`
          : i % 4 === 2
            ? ` $ ${amount}.50 `
            : `$${amount.toLocaleString("en-US")}.25`;
    const discount =
      i % 5 === 0 ? "N/A" : i % 3 === 0 ? "10%" : i % 3 === 1 ? " 12.5% " : "0%";
    const paid = i % 4 === 0 ? "Yes" : i % 4 === 1 ? "TRUE" : i % 4 === 2 ? "y" : "No";
    const day = 13 + (i % 15);
    const ordered =
      i % 3 === 0
        ? `${day}/02/2026`
        : i % 3 === 1
          ? `2026-02-${String(day).padStart(2, "0")}`
          : `${day}-Feb-2026`;
    rows.push([
      String(1000 + i),
      i % 6 === 0 ? ` ${cities[i % cities.length]} ` : cities[i % cities.length],
      amountText,
      discount,
      paid,
      ordered,
      i % 7 === 0 ? `Customer${i}@Example.COM` : `customer${i}@example.com`,
    ]);
  }
  // Planted defects with known counts.
  rows[3][1] = "New York"; // non-breaking space
  rows[5][2] = "$9,999.00"; // amount outlier
  rows[7][3] = "unknown"; // null token
  rows[9][4] = " maybe "; // inconsistent boolean cell, left untouched
  rows.push([...rows[2]]); // exact duplicate
  rows.push([...rows[2]]); // second exact duplicate
  return { headers, rows };
}

export function sampleCsv(): string {
  const table = sampleTable();
  const escape = (v: string) =>
    v.includes(",") ? `"${v.replaceAll('"', '""')}"` : v;
  return [table.headers, ...table.rows]
    .map((row) => row.map(escape).join(","))
    .join("\n") + "\n";
}
