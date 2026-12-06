from __future__ import annotations

from typing import Any

import pandas as pd

from app.engine.profiler import is_text_series
from app.engine.transformers import apply_step
from app.engine.validation import validate_pipeline_steps


def _series_changed(before: pd.Series, after: pd.Series) -> bool:
    if len(before) != len(after):
        return True
    if pd.api.types.is_bool_dtype(before) != pd.api.types.is_bool_dtype(after):
        return True
    if pd.api.types.is_datetime64_any_dtype(before) != pd.api.types.is_datetime64_any_dtype(after):
        return True
    if is_text_series(before) != is_text_series(after):
        return True
    for a, b in zip(before.tolist(), after.tolist()):
        a_na = pd.isna(a)
        b_na = pd.isna(b)
        if a_na and b_na:
            continue
        if a_na != b_na:
            return True
        if isinstance(a, bool) != isinstance(b, bool):
            return True
        if a != b:
            return True
    return False


def _df_changed(before: pd.DataFrame, after: pd.DataFrame) -> bool:
    if len(before) != len(after):
        return True
    before_cols = [str(c) for c in before.columns]
    after_cols = [str(c) for c in after.columns]
    if before_cols != after_cols:
        return True
    for c in after_cols:
        if _series_changed(before[c], after[c]):
            return True
    return False


def _check_pre_step_warning(
    df: pd.DataFrame, op: str, params: dict[str, Any]
) -> tuple[str | None, dict[str, Any]]:
    cols = set(str(c) for c in df.columns)
    col = str(params.get("column") or "")

    if op == "snake_case_headers":
        return None, {}

    if op == "drop_duplicates":
        subset = params.get("subset")
        if isinstance(subset, str) and subset and subset != "__all__":
            if subset not in cols:
                return "MISSING_COLUMN", {"columns": [subset]}
        elif isinstance(subset, list) and subset:
            missing = [str(c) for c in subset if str(c) not in cols]
            if missing:
                return "MISSING_COLUMN", {"columns": missing}
        return None, {}

    if op == "drop_missing_rows":
        if col and col != "__all__" and col not in cols:
            return "MISSING_COLUMN", {"columns": [col]}
        return None, {}

    if op == "trim_whitespace":
        if col and col != "__all_str__" and col not in cols:
            return "MISSING_COLUMN", {"columns": [col]}
        return None, {}

    if op == "merge_columns":
        sec = str(params.get("second_column") or "").strip()
        missing = [c for c in (col, sec) if not c or c not in cols]
        if missing:
            return "MISSING_COLUMN", {"columns": [c for c in missing if c]}
        return None, {}

    # All other operations require a specific source `column`
    if not col or col not in cols:
        return "MISSING_COLUMN", {"columns": [col] if col else []}

    if op == "rename_column":
        new_name = str(params.get("new_name") or "").strip()
        if new_name and new_name in cols and new_name != col:
            return "TARGET_EXISTS", {"column": new_name}

    if op == "drop_column" and len(df.columns) <= 1:
        return "LAST_COLUMN", {"column": col}

    return None, {}


def execute_pipeline_with_diagnostics(
    raw_df: pd.DataFrame, steps: list[dict[str, Any]]
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    """
    Validate and deterministically replay all transformation steps starting from raw_df,
    returning both the cleaned DataFrame and per-step diagnostics (missing target columns,
    no-op warnings, and available column snapshots before each step).
    Never mutates raw_df in place.
    """
    validate_pipeline_steps(steps)
    current = raw_df.copy()
    diagnostics: list[dict[str, Any]] = []

    for idx, step in enumerate(steps):
        avail_cols = [str(c) for c in current.columns]
        step_id = step.get("id")
        if not step.get("enabled", True):
            diagnostics.append(
                {
                    "step_index": idx,
                    "step_id": step_id,
                    "status": "disabled",
                    "warning_code": None,
                    "warning_params": {},
                    "available_columns": avail_cols,
                }
            )
            continue

        op = str(step.get("op", ""))
        params = step.get("params") or {}
        warn_code, warn_params = _check_pre_step_warning(current, op, params)
        next_df = apply_step(current, op, params)

        if warn_code is None and not _df_changed(current, next_df):
            warn_code = "NO_EFFECT"
            warn_params = {"op": op}

        diagnostics.append(
            {
                "step_index": idx,
                "step_id": step_id,
                "status": "warning" if warn_code else "ok",
                "warning_code": warn_code,
                "warning_params": warn_params,
                "available_columns": avail_cols,
            }
        )
        current = next_df

    return current, diagnostics


def execute_pipeline(raw_df: pd.DataFrame, steps: list[dict[str, Any]]) -> pd.DataFrame:
    """
    Deterministically replay all enabled transformation steps starting from raw_df.
    Never mutates raw_df in place.
    """
    cleaned, _ = execute_pipeline_with_diagnostics(raw_df, steps)
    return cleaned
