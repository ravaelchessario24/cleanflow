from __future__ import annotations

import math
from typing import Any

import pandas as pd

from app.engine.profiler import parse_currency_series


def _format_num_example(val: float) -> str:
    if val >= 1000 and float(val).is_integer():
        return f"{int(val):,}"
    return f"{val:,.2f}"


def generate_suggestions(
    raw_df: pd.DataFrame,
    raw_profile: dict[str, Any],
    current_profile: dict[str, Any],
) -> list[dict[str, Any]]:
    """
    Generate clinical, non-destructive profiling findings from the raw dataset profile
    and reflect resolution status against the current cleaned profile.
    """
    suggestions: list[dict[str, Any]] = []
    curr_cols = {c["name"]: c for c in current_profile["columns"]}
    total_rows = max(int(raw_profile.get("row_count", 1)), 1)

    # 1. Exact duplicate rows
    raw_dups = int(raw_profile.get("duplicate_rows", 0))
    if raw_dups > 0:
        dup_pct = round((raw_dups / total_rows) * 100.0, 2)
        suggestions.append(
            {
                "id": "sug_duplicates",
                "code": "DUPLICATE_ROWS",
                "column": None,
                "applied": int(current_profile.get("duplicate_rows", 0)) == 0,
                "informational": False,
                "params": {
                    "total_duplicates": raw_dups,
                    "duplicate_pct": dup_pct,
                },
                "steps": [
                    {
                        "op": "drop_duplicates",
                        "params": {"subset": None, "keep": "first"},
                    }
                ],
            }
        )

    # 2. Non-snake_case column headers
    messy_headers = [
        c["name"]
        for c in raw_profile["columns"]
        if any(ch.isupper() or ch in (" ", "-", ".") for ch in c["name"])
    ]
    if messy_headers:
        curr_messy = [
            c["name"]
            for c in current_profile["columns"]
            if any(ch.isupper() or ch in (" ", "-", ".") for ch in c["name"])
        ]
        suggestions.append(
            {
                "id": "sug_snake_case_headers",
                "code": "NON_SNAKE_HEADERS",
                "column": messy_headers[0],
                "applied": len(curr_messy) == 0,
                "informational": False,
                "params": {
                    "count": len(messy_headers),
                    "example": messy_headers[0],
                },
                "steps": [{"op": "snake_case_headers", "params": {}}],
            }
        )

    # 3. Per-column diagnostics
    for col in raw_profile["columns"]:
        name = col["name"]
        curr = curr_cols.get(name)
        ltype = col["logical_type"]
        subtype = col.get("mixed_subtype")

        # 3a. Categorical string whitespace / casing collisions (exclude TEXT & URL)
        ws = int(col.get("whitespace_count", 0))
        case_cnt = int(col.get("inconsistent_case_count", 0))
        if ltype == "STR" and (ws > 0 or case_cnt > 0):
            if ws > 0 and case_cnt > 0:
                code = "WHITESPACE_AND_CASING"
                steps = [
                    {"op": "trim_whitespace", "params": {"column": name}},
                    {"op": "change_case", "params": {"column": name, "case_type": "title"}},
                ]
                resolved = curr is None or (
                    int(curr.get("whitespace_count", 0)) == 0
                    and int(curr.get("inconsistent_case_count", 0)) == 0
                )
            elif ws > 0:
                code = "WHITESPACE_ONLY"
                steps = [{"op": "trim_whitespace", "params": {"column": name}}]
                resolved = curr is None or int(curr.get("whitespace_count", 0)) == 0
            else:
                code = "INCONSISTENT_CASING"
                steps = [{"op": "change_case", "params": {"column": name, "case_type": "title"}}]
                resolved = curr is None or int(curr.get("inconsistent_case_count", 0)) == 0

            suggestions.append(
                {
                    "id": f"sug_text_{name}",
                    "code": code,
                    "column": name,
                    "applied": resolved,
                    "informational": False,
                    "params": {
                        "column": name,
                        "whitespace_count": ws,
                        "case_count": case_cnt,
                    },
                    "steps": steps,
                }
            )

        # 3b. Free-text NLP corpus columns (case folding + cleansing candidate)
        if ltype == "TEXT":
            up_cnt = int(col.get("uppercase_count", 0))
            punct_cnt = int(col.get("punctuation_count", 0))
            url_cnt = int(col.get("url_html_count", 0))
            if up_cnt > 0 or punct_cnt > 0 or url_cnt > 0 or ws > 0:
                resolved = curr is None or (
                    int(curr.get("uppercase_count", 0)) == 0
                    and int(curr.get("punctuation_count", 0)) == 0
                    and int(curr.get("url_html_count", 0)) == 0
                    and int(curr.get("whitespace_count", 0)) == 0
                )
                suggestions.append(
                    {
                        "id": f"sug_nlp_{name}",
                        "code": "NLP_CORPUS_PREPROCESS",
                        "column": name,
                        "applied": resolved,
                        "informational": False,
                        "params": {
                            "column": name,
                            "avg_char_len": col.get("avg_char_len") or 0,
                            "uppercase_count": up_cnt,
                            "punctuation_count": punct_cnt,
                            "url_html_count": url_cnt,
                            "whitespace_count": ws,
                        },
                        "steps": [
                            {"op": "nlp_case_folding", "params": {"column": name}},
                            {
                                "op": "nlp_cleansing",
                                "params": {
                                    "column": name,
                                    "remove_urls_html": True,
                                    "remove_punctuation": True,
                                    "remove_numbers": False,
                                    "normalize_whitespace": True,
                                },
                            },
                        ],
                    }
                )

        # 3c. Currency strings vs unparsed plain numeric strings
        if ltype == "MIXED" and subtype in ("currency_numeric", "numeric_string"):
            is_currency = subtype == "currency_numeric"
            parsed = parse_currency_series(raw_df[name]).dropna()
            skew = float(parsed.skew()) if len(parsed) >= 3 else 0.0
            skew = round(skew, 2) if math.isfinite(skew) else 0.0
            max_val = float(parsed.max()) if len(parsed) > 0 else 0.0
            null_cnt = int(col.get("null_count", 0))
            null_pct = float(col.get("null_pct", 0.0))

            if null_cnt > 0 and null_pct <= 45.0:
                impute_method = "median" if abs(skew) > 1.0 else "mean"
                if is_currency:
                    code = "CURRENCY_SKEWED_NULLS" if impute_method == "median" else "CURRENCY_WITH_NULLS"
                else:
                    code = "NUMERIC_STRING_SKEWED_NULLS" if impute_method == "median" else "NUMERIC_STRING_WITH_NULLS"
                steps = [
                    {"op": "parse_currency", "params": {"column": name}},
                    {"op": "impute_missing", "params": {"column": name, "method": impute_method}},
                ]
                resolved = curr is None or (
                    curr.get("logical_type") in ("INT", "FLT")
                    and int(curr.get("null_count", 0)) == 0
                )
            else:
                code = "PARSE_CURRENCY_ONLY" if is_currency else "NUMERIC_STRING_ONLY"
                steps = [{"op": "parse_currency", "params": {"column": name}}]
                resolved = curr is None or curr.get("logical_type") in ("INT", "FLT")

            suggestions.append(
                {
                    "id": f"sug_numstr_{name}",
                    "code": code,
                    "column": name,
                    "applied": resolved,
                    "informational": False,
                    "params": {
                        "column": name,
                        "null_count": null_cnt,
                        "null_pct": null_pct,
                        "skewness": skew,
                        "max_example": _format_num_example(max_val),
                    },
                    "steps": steps,
                }
            )

        # 3d. Mixed date formats
        if ltype == "MIXED" and subtype == "mixed_dates":
            resolved = curr is None or curr.get("logical_type") == "DATE"
            suggestions.append(
                {
                    "id": f"sug_dates_{name}",
                    "code": "MIXED_DATE_FORMATS",
                    "column": name,
                    "applied": resolved,
                    "informational": False,
                    "params": {"column": name},
                    "steps": [{"op": "standardize_date", "params": {"column": name}}],
                }
            )

        # 3e. Native numeric nulls & outliers
        if ltype in ("INT", "FLT"):
            null_cnt = int(col.get("null_count", 0))
            null_pct = float(col.get("null_pct", 0.0))
            skew = float(col.get("skewness") or 0.0)
            outliers = int(col.get("iqr_outliers") or 0)

            if null_cnt > 0 and null_pct <= 45.0:
                method = "median" if abs(skew) > 1.0 else "mean"
                code = "NUMERIC_NULLS_MEDIAN" if method == "median" else "NUMERIC_NULLS_MEAN"
                resolved = curr is None or int(curr.get("null_count", 0)) == 0
                suggestions.append(
                    {
                        "id": f"sug_num_nulls_{name}",
                        "code": code,
                        "column": name,
                        "applied": resolved,
                        "informational": False,
                        "params": {
                            "column": name,
                            "null_count": null_cnt,
                            "null_pct": null_pct,
                            "skewness": round(skew, 2),
                        },
                        "steps": [
                            {"op": "impute_missing", "params": {"column": name, "method": method}}
                        ],
                    }
                )

            if outliers > 0:
                resolved = curr is None or int(curr.get("iqr_outliers") or 0) == 0
                suggestions.append(
                    {
                        "id": f"sug_outliers_{name}",
                        "code": "NUMERIC_IQR_OUTLIERS",
                        "column": name,
                        "applied": resolved,
                        "informational": False,
                        "params": {
                            "column": name,
                            "outlier_count": outliers,
                            "outlier_pct": round((outliers / max(int(col.get("non_null_count", 1)), 1)) * 100.0, 2),
                        },
                        "steps": [
                            {
                                "op": "handle_outliers",
                                "params": {"column": name, "method": "iqr", "action": "winsorize"},
                            }
                        ],
                    }
                )

        # 3f. High-null ratio notice (>= 45% NULL)
        if float(col.get("null_pct", 0.0)) >= 45.0 and name.lower() not in ("notes", "note"):
            suggestions.append(
                {
                    "id": f"sug_high_null_{name}",
                    "code": "HIGH_NULL_RATIO",
                    "column": name,
                    "applied": curr is None,
                    "informational": True,
                    "params": {
                        "column": name,
                        "null_pct": col.get("null_pct", 0.0),
                        "null_count": int(col.get("null_count", 0)),
                    },
                    "steps": [],
                }
            )

    return suggestions


def build_safe_trim_steps(current_profile: dict[str, Any]) -> list[dict[str, Any]]:
    steps: list[dict[str, Any]] = []
    if int(current_profile.get("duplicate_rows", 0)) > 0:
        steps.append(
            {
                "op": "drop_duplicates",
                "params": {"subset": None, "keep": "first"},
            }
        )
    ws_cols = [c["name"] for c in current_profile["columns"] if int(c.get("whitespace_count", 0)) > 0]
    for col_name in ws_cols:
        steps.append(
            {
                "op": "trim_whitespace",
                "params": {"column": col_name},
            }
        )
    return steps
