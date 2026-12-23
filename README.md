# cleancolumns

Spreadsheet cleaning assistant in TypeScript. It reads a messy CSV or TSV
export, infers a type for every column, applies a named transformation
plan with per cell provenance, and reports quality before and after.
Undo restores the input table exactly, including removed duplicate rows.

Live demo: https://mekala27-45.github.io/cleancolumns/

## Why

Real exports arrive with currency symbols in numeric columns, percents as
text, three date spellings in one column, null tokens like N/A and
unknown, city names in three cases, and duplicate rows. Cleaning by hand
in a spreadsheet leaves no record of what changed. cleancolumns makes
every change explicit, counted, and reversible.

## What it does

- Parses CSV, TSV, semicolon, and pipe files with quoted fields, escaped
  quotes, and embedded newlines. The delimiter is sniffed from the header.
- Infers integer, number, currency, percent, boolean, date, or text per
  column. A type wins when at least 80 percent of non-null cells parse as
  it. Confidence, nulls, distinct count, and inconsistent cells are
  reported per column.
- Canonicalizes values: currency to plain numbers with the currency code
  recorded in the profile, percents to fractions, dates to ISO form,
  booleans to true and false, null tokens to empty cells, emails to
  lowercase, whitespace and unicode noise removed.
- Collapses category case variants to the most frequent written form in
  low cardinality text columns, so new york and NEW YORK become the form
  the data mostly uses.
- Removes exact duplicate rows after cleaning, keeping the first copy.
- Flags numeric outliers with an IQR fence plus a robust median and MAD
  z score. Both gates must fire. Outliers are flagged by default, never
  silently deleted.
- Scores quality before and after from null share, inconsistent cells,
  whitespace noise, duplicate rows, and outlier share.
- Exports cleaned CSV plus Markdown, HTML, and JSON reports and a
  provenance file with before and after for every changed cell.

## Refusals instead of guesses

- Ambiguous slash dates such as 03/04/2026 refuse the run until a date
  order is set with `--date-order DMY` or `--date-order MDY`. Dates with
  a part greater than 12 read without a setting.
- Destructive outlier actions, drop and winsorize, refuse without
  `--confirm-destructive`.
- Ragged rows, duplicate headers, empty headers, and unterminated quotes
  refuse with every problem listed at once.
- Cells that do not parse under the inferred column type stay exactly as
  written and stay visible as inconsistent in the report.

## Run it

Node 22 or newer. No dependencies.

```bash
node src/cli.ts demo
node src/cli.ts eval
node src/cli.ts clean examples/messy-orders.csv --out out
node --test
```

The demo cleans a 26 row messy orders export: quality 96.3 to 98.8, 114
cell changes, 2 duplicate rows removed, 1 outlier flagged, undo exact.

## Architecture

- `src/parse.ts` delimited parsing, delimiter sniffing, writing.
- `src/infer.ts` value parsers and column type inference.
- `src/clean.ts` transformation plan, provenance, dedupe, outlier
  actions, exact undo.
- `src/quality.ts` quality score and outlier detection.
- `src/export.ts` Markdown, HTML, JSON, provenance, cleaned CSV.
- `src/sample.ts` messy sample with planted defects.
- `src/evaluate.ts` labeled gates with exact expected outcomes.
- `src/cli.ts` demo, eval, and clean commands.

Design notes are in `docs/architecture.md`.

## Limits

- One header row. Merged cells, multi row headers, and spreadsheet
  formulas are out of scope. Export to CSV first.
- Currency amounts become plain numbers. Mixed currency columns keep the
  majority code in the profile and need a split before analysis.
- Category case repair applies to text columns with at most 20 distinct
  values. Free text is left alone apart from whitespace and unicode.
- Outlier flags need at least 8 numeric values in a column.

## Roadmap

- Near duplicate row detection with a similarity threshold.
- Column rename and reorder plans with the same provenance model.
- Schema drift comparison between two exports of the same feed.
