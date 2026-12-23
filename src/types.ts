export interface Table {
  headers: string[];
  rows: string[][];
}

export type ColumnType =
  | "integer"
  | "number"
  | "currency"
  | "percent"
  | "boolean"
  | "date"
  | "text";

export type DateOrder = "DMY" | "MDY";

export interface CleanConfig {
  /** Required when a slash date column can be read both ways. */
  dateOrder?: DateOrder;
  /** Exact duplicate rows after cell cleaning. Default "exact". */
  dedupe?: "exact" | "none";
  /** Outlier handling. Default "flag". Drop and winsorize are destructive. */
  outlier?: "flag" | "drop" | "winsorize";
  /** Must be true before any destructive outlier action runs. */
  confirmDestructive?: boolean;
  /** Extra null tokens, matched case insensitively after trimming. */
  nullTokens?: string[];
  /** Columns forced to a type, overriding inference. */
  forceTypes?: Record<string, ColumnType>;
}

export interface ColumnProfile {
  header: string;
  type: ColumnType;
  /** Share of non-null cells that parse as the inferred type, 0 to 1. */
  confidence: number;
  nonNull: number;
  nulls: number;
  distinct: number;
  /** Non-null cells that do not parse as the inferred type. */
  inconsistent: number;
  currencyCode: string | null;
}

export interface CellChange {
  row: number;
  column: number;
  header: string;
  rule: string;
  before: string;
  after: string;
}

export interface RemovedRow {
  /** Index in the table before removal. */
  index: number;
  reason: string;
  row: string[];
}

export interface OutlierFlag {
  row: number;
  column: number;
  header: string;
  value: number;
  method: string;
  detail: string;
}

export interface QualityReport {
  score: number;
  rows: number;
  columns: number;
  nullCells: number;
  duplicateRows: number;
  inconsistentCells: number;
  whitespaceCells: number;
  outlierCells: number;
  perColumn: ColumnProfile[];
}

export interface TransformStep {
  rule: string;
  header: string | null;
  cells: number;
  detail: string;
}

export interface CleanResult {
  table: Table;
  profiles: ColumnProfile[];
  plan: TransformStep[];
  changes: CellChange[];
  removedRows: RemovedRow[];
  outliers: OutlierFlag[];
  qualityBefore: QualityReport;
  qualityAfter: QualityReport;
}

export class Refusal extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(problems.join("; "));
    this.problems = problems;
  }
}
