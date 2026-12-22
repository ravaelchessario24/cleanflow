export type SheetMode = "single" | "tabs" | "concat";

export interface SheetSummary {
  name: string;
  row_count: number;
  col_count: number;
  step_count: number;
  quality_score: number;
}

export interface RecentSessionItem {
  session_id: string;
  filename: string;
  file_type: string;
  sheet_name: string | null;
  sheet_mode?: SheetMode;
  row_count: number;
  col_count: number;
  quality_score: number;
  step_count: number;
  updated_at: string;
}

export interface PipelineStep {
  id?: string;
  op: string;
  params: Record<string, unknown>;
  enabled: boolean;
}

export interface TopValueItem {
  value: string;
  count: number;
}

export interface HistogramBar {
  label: string;
  count: number;
  height_pct: number;
}

export interface ColumnProfile {
  name: string;
  logical_type: "INT" | "FLT" | "STR" | "TEXT" | "URL" | "DATE" | "BOOL" | "MIXED" | string;
  mixed_subtype: string | null;
  null_count: number;
  null_pct: number;
  unique_count: number;
  non_null_count: number;
  cardinality_label: string;
  whitespace_count: number;
  inconsistent_case_count: number;
  avg_char_len: number | null;
  uppercase_count: number;
  url_html_count: number;
  punctuation_count: number;
  digit_count: number;
  mean: number | null;
  median: number | null;
  std: number | null;
  min: number | null;
  max: number | null;
  skewness: number | null;
  iqr_outliers: number | null;
  iqr_lower: number | null;
  iqr_upper: number | null;
  top_values: TopValueItem[];
  histogram: HistogramBar[];
}

export interface DatasetProfile {
  row_count: number;
  col_count: number;
  null_cells: number;
  duplicate_rows: number;
  completeness_pct: number;
  uniqueness_pct: number;
  valid_typed_cols: number;
  validity_pct: number;
  quality_score: number;
  columns: ColumnProfile[];
}

export interface GridCell {
  value: string | number | boolean | null;
  is_null: boolean;
  is_warn: boolean;
  has_ws: boolean;
}

export interface GridRow {
  row_num: number;
  cells: GridCell[];
}

export interface PaginatedGrid {
  page: number;
  page_size: number;
  total_rows: number;
  filtered_rows: number;
  total_pages: number;
  start_row: number;
  end_row: number;
  search: string;
  sort_by: string | null;
  sort_dir: "asc" | "desc" | null;
  rows: GridRow[];
}

export interface SuggestionStepSpec {
  op: string;
  params: Record<string, unknown>;
}

export interface Suggestion {
  id: string;
  code: string;
  column: string | null;
  applied: boolean;
  informational: boolean;
  params: Record<string, unknown>;
  steps: SuggestionStepSpec[];
}

export interface SessionMeta {
  session_id: string;
  filename: string;
  file_type: string;
  delimiter: string;
  encoding: string;
  sheet_name: string | null;
  sheet_mode?: SheetMode;
  available_sheets: string[];
  has_header: boolean;
}

export interface StepDiagnostic {
  step_index: number;
  step_id?: string | null;
  status: "ok" | "warning" | "disabled";
  warning_code: string | null;
  warning_params: Record<string, unknown>;
  available_columns: string[];
}

export interface WorkspaceResponse {
  meta: SessionMeta;
  raw_profile: DatasetProfile;
  profile: DatasetProfile;
  grid: PaginatedGrid;
  suggestions: Suggestion[];
  steps: PipelineStep[];
  step_diagnostics?: StepDiagnostic[];
  sheet_summaries?: SheetSummary[];
  pandas_script: string;
}
