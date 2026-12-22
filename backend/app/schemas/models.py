from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class SampleItem(BaseModel):
    id: str
    filename: str
    file_type: str
    dimensions: str
    issue_code: str


class RecentSessionItem(BaseModel):
    session_id: str
    filename: str
    file_type: str
    sheet_name: str | None = None
    sheet_mode: Literal["single", "tabs", "concat"] = "single"
    row_count: int
    col_count: int
    quality_score: int
    step_count: int
    updated_at: str


class SampleRequest(BaseModel):
    sample_id: str
    lang: Literal["en", "id"] = "en"
    page_size: int = Field(default=15, ge=1, le=200)


class PipelineStepModel(BaseModel):
    id: str | None = None
    op: str
    params: dict[str, Any] = Field(default_factory=dict)
    enabled: bool = True


class PipelineUpdateRequest(BaseModel):
    steps: list[PipelineStepModel] = Field(default_factory=list)


class TopValueItem(BaseModel):
    value: str
    count: int


class HistogramBar(BaseModel):
    label: str
    count: int
    height_pct: int


class ColumnProfileModel(BaseModel):
    name: str
    logical_type: str
    mixed_subtype: str | None = None
    null_count: int
    null_pct: float
    unique_count: int
    non_null_count: int
    cardinality_label: str
    whitespace_count: int
    inconsistent_case_count: int
    avg_char_len: float | None = None
    uppercase_count: int = 0
    url_html_count: int = 0
    punctuation_count: int = 0
    digit_count: int = 0
    mean: float | None = None
    median: float | None = None
    std: float | None = None
    min: float | None = None
    max: float | None = None
    skewness: float | None = None
    iqr_outliers: int | None = None
    iqr_lower: float | None = None
    iqr_upper: float | None = None
    top_values: list[TopValueItem] = Field(default_factory=list)
    histogram: list[HistogramBar] = Field(default_factory=list)


class DatasetProfileModel(BaseModel):
    row_count: int
    col_count: int
    null_cells: int
    duplicate_rows: int
    completeness_pct: float
    uniqueness_pct: float
    valid_typed_cols: int
    validity_pct: float
    quality_score: int
    columns: list[ColumnProfileModel]


class GridCellModel(BaseModel):
    value: Any = None
    is_null: bool
    is_warn: bool
    has_ws: bool


class GridRowModel(BaseModel):
    row_num: int
    cells: list[GridCellModel]


class PaginatedGridModel(BaseModel):
    page: int
    page_size: int
    total_rows: int
    filtered_rows: int
    total_pages: int
    start_row: int
    end_row: int
    search: str = ""
    sort_by: str | None = None
    sort_dir: str | None = None
    rows: list[GridRowModel]


class SuggestionStepSpec(BaseModel):
    op: str
    params: dict[str, Any] = Field(default_factory=dict)


class SuggestionModel(BaseModel):
    id: str
    code: str
    column: str | None = None
    applied: bool
    informational: bool = False
    params: dict[str, Any] = Field(default_factory=dict)
    steps: list[SuggestionStepSpec] = Field(default_factory=list)


class SessionMetaModel(BaseModel):
    session_id: str
    filename: str
    file_type: str
    delimiter: str
    encoding: str = "utf-8"
    sheet_name: str | None = None
    sheet_mode: Literal["single", "tabs", "concat"] = "single"
    available_sheets: list[str] = Field(default_factory=list)
    has_header: bool = True


class SheetSummaryModel(BaseModel):
    name: str
    row_count: int
    col_count: int
    step_count: int
    quality_score: int


class StepDiagnosticModel(BaseModel):
    step_index: int
    step_id: str | None = None
    status: Literal["ok", "warning", "disabled"] = "ok"
    warning_code: str | None = None
    warning_params: dict[str, Any] = Field(default_factory=dict)
    available_columns: list[str] = Field(default_factory=list)


class WorkspaceResponse(BaseModel):
    meta: SessionMetaModel
    raw_profile: DatasetProfileModel
    profile: DatasetProfileModel
    grid: PaginatedGridModel
    suggestions: list[SuggestionModel]
    steps: list[PipelineStepModel]
    step_diagnostics: list[StepDiagnosticModel] = Field(default_factory=list)
    sheet_summaries: list[SheetSummaryModel] = Field(default_factory=list)
    pandas_script: str
