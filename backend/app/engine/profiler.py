from __future__ import annotations

import math
import re
from typing import Any

import numpy as np
import pandas as pd


_URL_EXACT_RE = re.compile(r"^\s*https?://\S+\s*$", re.IGNORECASE)
_CURRENCY_TOKEN_RE = re.compile(
    r"^\s*(?:Rp\.?|IDR|USD|EUR|GBP|\$|€|£)?\s*[+-]?\s*\d[\d.,]*\s*$",
    re.IGNORECASE,
)
_HAS_CURRENCY_SYM_RE = re.compile(r"(?:Rp\.?|IDR|USD|EUR|GBP|\$|€|£)", re.IGNORECASE)
_ID_THOUSANDS_DOT_RE = re.compile(r"^[+-]?\d{1,3}(?:\.\d{3})+$")
_US_THOUSANDS_COMMA_RE = re.compile(r"^[+-]?\d{1,3}(?:,\d{3})+$")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_DMY_SLASH_RE = re.compile(r"^\d{1,2}/\d{1,2}/\d{4}$")
_DMY_DASH_RE = re.compile(r"^\d{1,2}-\d{1,2}-\d{4}$")
_YMD_SLASH_RE = re.compile(r"^\d{4}/\d{1,2}/\d{1,2}$")

_UPPER_RE = re.compile(r"[A-Z]")
_URL_HTML_RE = re.compile(r"https?://|www\.|<[a-zA-Z][^>]*>", re.IGNORECASE)
_PUNCT_RE = re.compile(r"[^\w\s]")
_DIGIT_RE = re.compile(r"\d")


def is_text_series(s: pd.Series) -> bool:
    if pd.api.types.is_bool_dtype(s) or pd.api.types.is_numeric_dtype(s) or pd.api.types.is_datetime64_any_dtype(s):
        return False
    return bool(pd.api.types.is_string_dtype(s) or s.dtype == object)


def parse_currency_value(val: Any) -> float | None:
    if val is None or pd.isna(val):
        return None
    if isinstance(val, (int, float, np.integer, np.floating)):
        fval = float(val)
        return fval if math.isfinite(fval) else None

    raw = str(val).strip()
    if not raw:
        return None
    cleaned = re.sub(r"(?:Rp\.?|IDR|USD|EUR|GBP|\$|€|£|\s)", "", raw, flags=re.IGNORECASE)
    if not cleaned:
        return None

    if "." in cleaned and "," in cleaned:
        if cleaned.rfind(",") > cleaned.rfind("."):
            cleaned = cleaned.replace(".", "").replace(",", ".")
        else:
            cleaned = cleaned.replace(",", "")
    elif "." in cleaned:
        if _ID_THOUSANDS_DOT_RE.match(cleaned):
            cleaned = cleaned.replace(".", "")
    elif "," in cleaned:
        if _US_THOUSANDS_COMMA_RE.match(cleaned):
            cleaned = cleaned.replace(",", "")
        else:
            cleaned = cleaned.replace(",", ".")

    try:
        num = float(cleaned)
        return num if math.isfinite(num) else None
    except ValueError:
        return None


def parse_currency_series(s: pd.Series) -> pd.Series:
    parsed = [parse_currency_value(v) for v in s.tolist()]
    return pd.Series(parsed, index=s.index, dtype="float64")


def _safe_float(val: Any, digits: int = 2) -> float | None:
    if val is None or pd.isna(val):
        return None
    try:
        f = float(val)
        if not math.isfinite(f):
            return None
        return round(f, digits)
    except (TypeError, ValueError):
        return None


def _date_pattern_name(text: str) -> str | None:
    t = text.strip()
    if _ISO_DATE_RE.match(t):
        return "iso"
    if _DMY_SLASH_RE.match(t):
        return "dmy_slash"
    if _DMY_DASH_RE.match(t):
        return "dmy_dash"
    if _YMD_SLASH_RE.match(t):
        return "ymd_slash"
    return None


def detect_column_kind(s: pd.Series) -> dict[str, Any]:
    if pd.api.types.is_bool_dtype(s):
        return {"logical_type": "BOOL", "mixed_subtype": None}
    if pd.api.types.is_integer_dtype(s):
        return {"logical_type": "INT", "mixed_subtype": None}
    if pd.api.types.is_float_dtype(s):
        return {"logical_type": "FLT", "mixed_subtype": None}
    if pd.api.types.is_datetime64_any_dtype(s):
        return {"logical_type": "DATE", "mixed_subtype": None}

    non_null_str = [str(v) for v in s.dropna().tolist() if str(v).strip() != ""]
    if not non_null_str:
        return {"logical_type": "STR", "mixed_subtype": None}

    sample = non_null_str[:500]
    n = len(sample)

    # 1. URL columns (e.g., product href links)
    url_hits = sum(1 for v in sample if _URL_EXACT_RE.match(v))
    if url_hits / n >= 0.7:
        return {"logical_type": "URL", "mixed_subtype": None}

    # 2. Currency vs unparsed numeric strings (require >=80% parseable numeric tokens)
    num_hits = sum(
        1 for v in sample if _CURRENCY_TOKEN_RE.match(v) and parse_currency_value(v) is not None
    )
    if num_hits / n >= 0.8:
        cur_sym_hits = sum(1 for v in sample if _HAS_CURRENCY_SYM_RE.search(v))
        if cur_sym_hits / n >= 0.15:
            return {"logical_type": "MIXED", "mixed_subtype": "currency_numeric"}
        return {"logical_type": "MIXED", "mixed_subtype": "numeric_string"}

    # 3. Date strings
    pattern_counts: dict[str, int] = {}
    for v in sample:
        p = _date_pattern_name(v)
        if p:
            pattern_counts[p] = pattern_counts.get(p, 0) + 1
    total_date_hits = sum(pattern_counts.values())
    if total_date_hits / n >= 0.6:
        if len(pattern_counts) == 1 and "iso" in pattern_counts and total_date_hits / n >= 0.9:
            return {"logical_type": "DATE", "mixed_subtype": None}
        return {"logical_type": "MIXED", "mixed_subtype": "mixed_dates"}

    # 4. Free-text NLP corpus columns (titles, descriptions, reviews, ingredients)
    avg_len = sum(len(v) for v in sample) / n
    avg_words = sum(len(v.split()) for v in sample) / n
    if avg_len >= 28.0 or avg_words >= 4.5:
        return {"logical_type": "TEXT", "mixed_subtype": "nlp_corpus"}

    return {"logical_type": "STR", "mixed_subtype": None}


def _numeric_histogram(values: pd.Series, bins: int = 10) -> list[dict[str, Any]]:
    clean = values.dropna().astype("float64")
    if len(clean) == 0:
        return []
    vmin = float(clean.min())
    vmax = float(clean.max())
    if not (math.isfinite(vmin) and math.isfinite(vmax)):
        return []
    if vmin == vmax:
        return [{"label": f"{vmin:,.2f}", "count": int(len(clean)), "height_pct": 100}]

    counts, edges = np.histogram(clean.to_numpy(), bins=bins)
    max_count = max(int(counts.max()) if len(counts) > 0 else 1, 1)
    bars: list[dict[str, Any]] = []
    for i, cnt in enumerate(counts):
        c_int = int(cnt)
        pct = max(2, int(round((c_int / max_count) * 100))) if c_int > 0 else 0
        bars.append(
            {
                "label": f"{edges[i]:,.0f} - {edges[i + 1]:,.0f}",
                "count": c_int,
                "height_pct": pct,
            }
        )
    return bars


def _categorical_histogram(s: pd.Series, limit: int = 10) -> list[dict[str, Any]]:
    vc = s.dropna().astype(str).value_counts().head(limit)
    if len(vc) == 0:
        return []
    max_count = max(int(vc.max()), 1)
    bars: list[dict[str, Any]] = []
    for val, cnt in vc.items():
        c_int = int(cnt)
        pct = max(6, int(round((c_int / max_count) * 100)))
        bars.append({"label": str(val)[:48], "count": c_int, "height_pct": pct})
    return bars


def profile_dataframe(df: pd.DataFrame) -> dict[str, Any]:
    row_count = int(len(df))
    col_count = int(len(df.columns))
    total_cells = max(row_count * col_count, 1)
    null_cells = int(df.isna().sum().sum()) if col_count > 0 else 0
    duplicate_rows = int(df.duplicated().sum()) if row_count > 0 and col_count > 0 else 0

    completeness_pct = round(((total_cells - null_cells) / total_cells) * 100.0, 1)
    uniqueness_pct = round(((row_count - duplicate_rows) / max(row_count, 1)) * 100.0, 1)

    columns_profile: list[dict[str, Any]] = []
    valid_typed_cols = 0
    total_dirty_text_cells = 0

    for col in df.columns:
        s = df[col]
        kind = detect_column_kind(s)
        logical_type = kind["logical_type"]
        mixed_subtype = kind["mixed_subtype"]
        if logical_type != "MIXED":
            valid_typed_cols += 1

        null_count = int(s.isna().sum())
        non_null_count = row_count - null_count
        null_pct = round((null_count / max(row_count, 1)) * 100.0, 2)
        unique_count = int(s.nunique(dropna=True))

        ws_count = 0
        case_issue_count = 0
        avg_char_len: float | None = None
        uppercase_count = 0
        url_html_count = 0
        punctuation_count = 0
        digit_count = 0

        if is_text_series(s):
            raw_non_null = [v for v in s.dropna().tolist() if isinstance(v, str)]
            if raw_non_null:
                ws_count = sum(1 for v in raw_non_null if v != v.strip())
                total_dirty_text_cells += ws_count
                avg_char_len = round(sum(len(v) for v in raw_non_null) / len(raw_non_null), 1)

                if logical_type == "TEXT":
                    uppercase_count = sum(1 for v in raw_non_null if _UPPER_RE.search(v))
                    url_html_count = sum(1 for v in raw_non_null if _URL_HTML_RE.search(v))
                    punctuation_count = sum(1 for v in raw_non_null if _PUNCT_RE.search(v))
                    digit_count = sum(1 for v in raw_non_null if _DIGIT_RE.search(v))

                if mixed_subtype is None and logical_type == "STR":
                    stripped = [v.strip() for v in raw_non_null if v.strip()]
                    looks_like_email_or_code = (
                        sum(1 for v in stripped[:100] if "@" in v or re.match(r"^[A-Z]{2,5}-\d+$", v))
                        / max(len(stripped[:100]), 1)
                        > 0.5
                    )
                    if not looks_like_email_or_code and stripped:
                        groups: dict[str, set[str]] = {}
                        for v in stripped:
                            groups.setdefault(v.lower(), set()).add(v)
                        colliding_keys = {k for k, forms in groups.items() if len(forms) > 1}
                        if colliding_keys:
                            case_issue_count = sum(
                                1 for v in stripped if v.lower() in colliding_keys and v != v.title()
                            )
                        elif ws_count > 0:
                            has_upper_or_lower = any(v.islower() or v.isupper() for v in stripped)
                            has_title = any(v == v.title() and not v.isupper() for v in stripped)
                            if has_upper_or_lower and has_title:
                                case_issue_count = sum(1 for v in stripped if v != v.title())
                        total_dirty_text_cells += case_issue_count

        col_info: dict[str, Any] = {
            "name": str(col),
            "logical_type": logical_type,
            "mixed_subtype": mixed_subtype,
            "null_count": null_count,
            "null_pct": null_pct,
            "unique_count": unique_count,
            "non_null_count": non_null_count,
            "cardinality_label": f"{unique_count:,} / {non_null_count:,}",
            "whitespace_count": ws_count,
            "inconsistent_case_count": case_issue_count,
            "avg_char_len": avg_char_len,
            "uppercase_count": uppercase_count,
            "url_html_count": url_html_count,
            "punctuation_count": punctuation_count,
            "digit_count": digit_count,
            "mean": None,
            "median": None,
            "std": None,
            "min": None,
            "max": None,
            "skewness": None,
            "iqr_outliers": None,
            "iqr_lower": None,
            "iqr_upper": None,
            "top_values": [],
            "histogram": [],
        }

        if logical_type in ("INT", "FLT"):
            num_s = pd.to_numeric(s, errors="coerce").dropna()
            if len(num_s) > 0:
                q1 = float(num_s.quantile(0.25))
                q3 = float(num_s.quantile(0.75))
                iqr = q3 - q1
                low = q1 - 1.5 * iqr
                high = q3 + 1.5 * iqr
                outliers = int(((num_s < low) | (num_s > high)).sum()) if iqr > 0 else 0
                col_info.update(
                    {
                        "mean": _safe_float(num_s.mean(), 2),
                        "median": _safe_float(num_s.median(), 2),
                        "std": _safe_float(num_s.std(), 2),
                        "min": _safe_float(num_s.min(), 2),
                        "max": _safe_float(num_s.max(), 2),
                        "skewness": _safe_float(num_s.skew(), 2) if len(num_s) >= 3 else 0.0,
                        "iqr_outliers": outliers,
                        "iqr_lower": _safe_float(low, 4),
                        "iqr_upper": _safe_float(high, 4),
                        "histogram": _numeric_histogram(num_s, bins=10),
                    }
                )
        else:
            vc = s.dropna().astype(str).value_counts().head(5)
            col_info["top_values"] = [{"value": str(k)[:60], "count": int(v)} for k, v in vc.items()]
            col_info["histogram"] = _categorical_histogram(s, limit=10)
            if mixed_subtype in ("currency_numeric", "numeric_string"):
                parsed_num = parse_currency_series(s).dropna()
                if len(parsed_num) >= 3:
                    q1 = float(parsed_num.quantile(0.25))
                    q3 = float(parsed_num.quantile(0.75))
                    iqr = q3 - q1
                    col_info["iqr_lower"] = _safe_float(q1 - 1.5 * iqr, 4)
                    col_info["iqr_upper"] = _safe_float(q3 + 1.5 * iqr, 4)
                    col_info["skewness"] = _safe_float(parsed_num.skew(), 2)

        columns_profile.append(col_info)

    type_validity_pct = (valid_typed_cols / max(col_count, 1)) * 100.0
    text_cleanliness_pct = ((total_cells - min(total_dirty_text_cells, total_cells)) / total_cells) * 100.0
    validity_pct = round(0.65 * type_validity_pct + 0.35 * text_cleanliness_pct, 1)

    quality_score = int(
        round(
            max(
                0.0,
                min(
                    100.0,
                    0.35 * completeness_pct + 0.25 * uniqueness_pct + 0.40 * validity_pct,
                ),
            )
        )
    )

    return {
        "row_count": row_count,
        "col_count": col_count,
        "null_cells": null_cells,
        "duplicate_rows": duplicate_rows,
        "completeness_pct": completeness_pct,
        "uniqueness_pct": uniqueness_pct,
        "valid_typed_cols": valid_typed_cols,
        "validity_pct": validity_pct,
        "quality_score": quality_score,
        "columns": columns_profile,
    }


def _serialize_cell_value(v: Any) -> Any:
    if v is None or pd.isna(v):
        return None
    if isinstance(v, (pd.Timestamp,)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating, float)):
        f = float(v)
        if not math.isfinite(f):
            return None
        if f.is_integer():
            return int(f)
        return round(f, 4)
    if isinstance(v, (np.bool_, bool)):
        return bool(v)
    return str(v)


def get_paginated_grid(
    df: pd.DataFrame,
    profile: dict[str, Any],
    page: int = 1,
    page_size: int = 15,
    search: str | None = None,
    sort_by: str | None = None,
    sort_dir: str | None = None,
) -> dict[str, Any]:
    total_rows = int(len(df))
    page_size = max(1, min(int(page_size), 200))
    col_meta = {c["name"]: c for c in profile["columns"]}
    col_names = [str(c) for c in df.columns]

    view_df = df
    clean_search = (search or "").strip()
    if clean_search and len(view_df) > 0 and len(col_names) > 0:
        needle = clean_search.lower()
        mask = pd.Series(False, index=view_df.index)
        for col in col_names:
            col_hits = view_df[col].astype("string").str.lower().str.contains(needle, na=False, regex=False)
            mask = mask | col_hits
        view_df = view_df.loc[mask]

    applied_sort_by: str | None = None
    applied_sort_dir: str | None = None
    if sort_by and sort_by in col_names and sort_dir in ("asc", "desc") and len(view_df) > 0:
        applied_sort_by = sort_by
        applied_sort_dir = sort_dir
        ascending = sort_dir == "asc"
        meta = col_meta.get(sort_by, {})
        if meta.get("mixed_subtype") in ("currency_numeric", "numeric_string"):
            sort_key = parse_currency_series(view_df[sort_by])
            order = sort_key.sort_values(ascending=ascending, kind="mergesort", na_position="last").index
            view_df = view_df.loc[order]
        else:
            view_df = view_df.sort_values(
                by=sort_by,
                ascending=ascending,
                kind="mergesort",
                na_position="last",
            )

    filtered_rows = int(len(view_df))
    total_pages = max(1, math.ceil(filtered_rows / page_size))
    safe_page = max(1, min(int(page), total_pages))

    start = (safe_page - 1) * page_size
    end = min(start + page_size, filtered_rows)
    slice_df = view_df.iloc[start:end]

    rows_out: list[dict[str, Any]] = []
    for pos, (orig_idx, row) in enumerate(slice_df.iterrows()):
        cells: list[dict[str, Any]] = []
        for col in col_names:
            raw_val = row[col]
            meta = col_meta.get(col, {})
            is_null = bool(pd.isna(raw_val))
            has_ws = False
            is_warn = False

            if not is_null:
                if isinstance(raw_val, str) and raw_val != raw_val.strip():
                    has_ws = True
                    is_warn = True
                elif meta.get("logical_type") in ("INT", "FLT"):
                    low = meta.get("iqr_lower")
                    high = meta.get("iqr_upper")
                    if low is not None and high is not None:
                        try:
                            num = float(raw_val)
                            if math.isfinite(num) and (num < low or num > high):
                                is_warn = True
                        except (TypeError, ValueError):
                            pass
                elif meta.get("mixed_subtype") == "currency_numeric":
                    high = meta.get("iqr_upper")
                    if high is not None:
                        parsed = parse_currency_value(raw_val)
                        if parsed is not None and parsed > high * 3:
                            is_warn = True

            cells.append(
                {
                    "value": _serialize_cell_value(raw_val),
                    "is_null": is_null,
                    "is_warn": is_warn,
                    "has_ws": has_ws,
                }
            )

        row_num = int(orig_idx) + 1 if isinstance(orig_idx, (int, np.integer)) else start + pos + 1
        rows_out.append({"row_num": row_num, "cells": cells})

    return {
        "page": safe_page,
        "page_size": page_size,
        "total_rows": total_rows,
        "filtered_rows": filtered_rows,
        "total_pages": total_pages,
        "start_row": start + 1 if filtered_rows > 0 else 0,
        "end_row": end,
        "search": clean_search,
        "sort_by": applied_sort_by,
        "sort_dir": applied_sort_dir,
        "rows": rows_out,
    }
