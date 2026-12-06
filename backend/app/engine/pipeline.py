from __future__ import annotations

from typing import Any

import pandas as pd

from app.engine.transformers import apply_step


def execute_pipeline(raw_df: pd.DataFrame, steps: list[dict[str, Any]]) -> pd.DataFrame:
    """
    Deterministically replay all enabled transformation steps starting from raw_df.
    Never mutates raw_df in place.
    """
    current = raw_df.copy()
    for step in steps:
        if not step.get("enabled", True):
            continue
        op = str(step.get("op", ""))
        params = step.get("params") or {}
        current = apply_step(current, op, params)
    return current
