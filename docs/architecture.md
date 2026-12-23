# Architecture

## Decisions

Type inference uses an 80 percent parse share. Below that, a column is
text and nothing is rewritten beyond whitespace, unicode, email case,
and category case. The threshold keeps a mostly numeric column with a
few stray notes typed, while a genuinely mixed column stays untouched.
Inconsistent cells are counted and left as written. Guessing a repair
for a cell that does not parse would hide exactly the rows a person
needs to see.

Ambiguous slash dates refuse the whole run. 03/04/2026 has two valid
readings, and picking one silently corrupts every downstream join. The
refusal names the column and the count, and one flag resolves it. Dates
with a part greater than 12 are unambiguous and need no flag.

Outliers need two gates: outside the 1.5 IQR fence and a robust z score
above 3.5 from median and MAD. Either gate alone pages on ordinary
spread in skewed columns. Together they flag values that are extreme by
both spread measures. The default action is flag only. Drop and
winsorize change data, so both require explicit confirmation, and both
record provenance so undo stays exact.

Provenance is the core contract. Every cell change stores row, column,
header, rule, before, and after. Removed rows store their original index
and original text. Undo reinserts removed rows at their indexes, then
reverses cell changes in exact reverse application order. A cell changed
twice, cleaned then winsorized, walks back through both values. The
evaluation gates check undo equality cell for cell, including after a
confirmed outlier drop.

Category case repair collapses variants to the most frequent written
form instead of forcing title case. The data already votes on its own
spelling, and forms like McAllen or eBay survive when they dominate.
The repair only runs on text columns with at most 20 distinct values,
which separates categories from free text.

## Tradeoffs

Currency becomes a plain number and the code moves to the column
profile. That makes the cleaned table directly analyzable, at the cost
of a mixed currency column losing per cell codes. The profile records
the majority code, and the report names the rule, so the loss is visible
rather than silent.

Percent becomes a fraction. 12.5 percent becomes 0.125, which is the
form analysis tools expect, and the plan detail states the conversion.

Quality score weights are judgment calls: inconsistent cells weigh most,
then nulls, duplicates, outliers, and whitespace noise. The score is a
before and after comparison signal, not an absolute grade. Per column
profiles carry the detail behind the number.

## Verification

Evaluation gates use planted defects with exact expected counts: type
inference, duplicate removal, outlier flag, undo equality, case
collapse, canonical forms, ambiguity refusal, destructive gating,
invalid input refusal, TSV round trip, and idempotence. Cleaning cleaned
output must change nothing, which catches rules that fight each other.
