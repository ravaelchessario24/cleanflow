from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any

import numpy as np
import pandas as pd

from app.engine.profiler import is_text_series, parse_currency_series
from app.engine.validation import validate_regex_pattern


_YMD_DATE_RE = re.compile(
    r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$"
)
_SL_DATE_RE = re.compile(
    r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$"
)
_D_MON_Y_RE = re.compile(r"^(\d{1,2})[\s-]+([A-Za-z]+)[\s-]+(\d{4})$")
_MON_D_Y_RE = re.compile(r"^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$")
_MONTH_MAP: dict[str, int] = {
    "jan": 1, "january": 1, "januari": 1,
    "feb": 2, "february": 2, "februari": 2,
    "mar": 3, "march": 3, "maret": 3,
    "apr": 4, "april": 4,
    "may": 5, "mei": 5,
    "jun": 6, "june": 6, "juni": 6,
    "jul": 7, "july": 7, "juli": 7,
    "aug": 8, "august": 8, "agu": 8, "agustus": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "okt": 10, "oktober": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12, "des": 12, "desember": 12,
}

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_HTML_ENTITY_RE = re.compile(r"&[a-zA-Z0-9#]+;")
_URL_RE = re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE)
_MOJIBAKE_RE = re.compile(r"(?:\ufffd|ï¿½|ï\s*½)+", re.IGNORECASE)
_PUNCT_SYM_RE = re.compile(r"[^a-zA-Z0-9\s]")
_DIGITS_RE = re.compile(r"\d+")
_MULTI_SPACE_RE = re.compile(r"\s+")
_WORD_TOKEN_RE = re.compile(r"\b\w+\b")

STOPWORDS_ID: frozenset[str] = frozenset(
    {
        "ada", "adalah", "adanya", "adapun", "agak", "agar", "akan", "akhir", "aku",
        "antara", "apa", "apabila", "apakah", "atas", "atau", "awal", "bagai",
        "bagaimana", "bagi", "bahkan", "bahwa", "baik", "banyak", "baru", "bawah",
        "beberapa", "begini", "begitu", "belum", "benar", "berada", "berapa",
        "berikut", "bersama", "besar", "bila", "bisa", "boleh", "buat", "bukan",
        "cuma", "dalam", "dan", "dapat", "dari", "daripada", "datang", "dekat",
        "demi", "demikian", "dengan", "depan", "di", "dia", "dimana", "diri",
        "dirinya", "dll", "dsb", "dst", "dua", "dulu", "empat", "enggak", "gak",
        "guna", "hal", "hampir", "hanya", "hari", "harus", "hendak", "hingga", "ia",
        "ialah", "ibu", "ingin", "ini", "itu", "jadi", "jangan", "jauh", "jika",
        "jikalau", "juga", "jumlah", "kah", "kalau", "kali", "kami", "kamu", "kapan",
        "karena", "kata", "ke", "kecil", "kedua", "keluar", "kembali", "kemudian",
        "kepada", "ketika", "khusus", "kini", "kira", "kita", "kok", "kurang", "lagi",
        "lah", "lain", "lainnya", "lalu", "lama", "langsung", "lebih", "lewat", "lima",
        "luar", "macam", "maka", "makin", "malah", "mampu", "mana", "masa", "masih",
        "masing", "masuk", "mau", "maupun", "melainkan", "melakukan", "melalui",
        "memang", "memberi", "membuat", "memiliki", "menjadi", "menurut", "mereka",
        "merupakan", "meski", "meskipun", "milik", "misal", "mulai", "mungkin", "nah",
        "naik", "namun", "nanti", "nya", "oleh", "orang", "pada", "padahal", "paling",
        "panjang", "para", "pasti", "per", "perlu", "pernah", "pertama", "pula",
        "pun", "punya", "saat", "saja", "sama", "sambil", "sampai", "sana", "sangat",
        "satu", "saya", "sebab", "sebagai", "sebagian", "sebelum", "sebenarnya",
        "secara", "sedang", "sedangkan", "sedikit", "segala", "segera", "sehingga",
        "sejak", "sekali", "sekarang", "sekitar", "selain", "selalu", "selama",
        "seluruh", "semakin", "sementara", "semua", "sendiri", "seorang", "seperti",
        "sering", "serta", "sesuai", "setelah", "setiap", "siapa", "sini", "situ",
        "suatu", "sudah", "supaya", "tadi", "tahu", "tak", "tanpa", "tapi", "telah",
        "tempat", "tengah", "tentang", "tentu", "tepat", "terakhir", "terdapat",
        "terhadap", "terjadi", "terlalu", "termasuk", "ternyata", "tersebut", "terus",
        "terutama", "tetap", "tetapi", "tiap", "tidak", "tiga", "tinggi", "toh",
        "turut", "umum", "untuk", "usai", "waduh", "waktu", "walau", "walaupun",
        "ya", "yaitu", "yakni", "yang",
    }
)

STOPWORDS_EN: frozenset[str] = frozenset(
    {
        "a", "about", "above", "after", "again", "against", "all", "am", "an", "and",
        "any", "are", "as", "at", "be", "because", "been", "before", "being", "below",
        "between", "both", "but", "by", "can", "could", "did", "do", "does", "doing",
        "down", "during", "each", "few", "for", "from", "further", "had", "has",
        "have", "having", "he", "her", "here", "hers", "herself", "him", "himself",
        "his", "how", "i", "if", "in", "into", "is", "it", "its", "itself", "just",
        "me", "more", "most", "my", "myself", "no", "nor", "not", "now", "of", "off",
        "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out",
        "over", "own", "same", "she", "should", "so", "some", "such", "than", "that",
        "the", "their", "theirs", "them", "themselves", "then", "there", "these",
        "they", "this", "those", "through", "to", "too", "under", "until", "up",
        "very", "was", "we", "were", "what", "when", "where", "which", "while", "who",
        "whom", "why", "will", "with", "would", "you", "your", "yours", "yourself",
        "yourselves",
    }
)

_BOOL_TRUTHY: frozenset[str] = frozenset({"true", "1", "yes", "y", "ya", "t"})
_BOOL_FALSY: frozenset[str] = frozenset({"false", "0", "no", "n", "tidak", "f"})


def _is_real_numeric_dtype(s: pd.Series) -> bool:
    return bool(pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s))


def _valid_ymd(y: int, mo: int, d: int) -> str | None:
    if y < 1000 or y > 9999:
        return None
    try:
        return datetime(y, mo, d).strftime("%Y-%m-%d")
    except ValueError:
        return None


def _detect_column_prefer_mdy(values: list[Any]) -> bool:
    dmy_hits = 0
    mdy_hits = 0
    for val in values:
        if val is None or pd.isna(val):
            continue
        if isinstance(val, (bool, int, float, np.integer, np.floating, pd.Timestamp, datetime, date)):
            continue
        raw = str(val).strip()
        if not raw:
            continue
        m = _SL_DATE_RE.match(raw)
        if not m:
            continue
        a = int(m.group(1))
        b = int(m.group(2))
        if a > 12 and 1 <= b <= 12:
            dmy_hits += 1
        elif 1 <= a <= 12 and b > 12:
            mdy_hits += 1
    return mdy_hits > dmy_hits


def standardize_date_values(values: list[Any], keep_invalid: bool = True) -> list[Any]:
    prefer_mdy = _detect_column_prefer_mdy(values)
    result: list[Any] = []
    for val in values:
        if val is None or pd.isna(val):
            result.append(None)
            continue
        if isinstance(val, (pd.Timestamp, datetime, date)):
            result.append(val.strftime("%Y-%m-%d"))
            continue
        if isinstance(val, (bool, int, float, np.integer, np.floating)):
            result.append(val if keep_invalid else None)
            continue
        raw = str(val).strip()
        if not raw:
            result.append(None)
            continue

        iso: str | None = None
        m = _YMD_DATE_RE.match(raw)
        if m:
            iso = _valid_ymd(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        else:
            m = _SL_DATE_RE.match(raw)
            if m:
                a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
                mo, d = (a, b) if prefer_mdy else (b, a)
                iso = _valid_ymd(y, mo, d)
            else:
                m = _D_MON_Y_RE.match(raw)
                if m:
                    mon = _MONTH_MAP.get(m.group(2).lower())
                    if mon is not None:
                        iso = _valid_ymd(int(m.group(3)), mon, int(m.group(1)))
                else:
                    m = _MON_D_Y_RE.match(raw)
                    if m:
                        mon = _MONTH_MAP.get(m.group(1).lower())
                        if mon is not None:
                            iso = _valid_ymd(int(m.group(3)), mon, int(m.group(2)))

        if iso is not None:
            result.append(iso)
        else:
            result.append(val if keep_invalid else None)
    return result


def _to_snake_case(name: str) -> str:
    s = name.strip()
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s)
    s = re.sub(r"[^a-zA-Z0-9]+", "_", s)
    s = re.sub(r"_+", "_", s).strip("_").lower()
    return s or "column"


def _resolve_target_column(col: str, params: dict[str, Any]) -> str:
    custom = str(params.get("output_column") or "").strip()
    return custom if custom else col


def apply_step(df: pd.DataFrame, op: str, params: dict[str, Any]) -> pd.DataFrame:
    """
    Execute a single atomic, Pandas 3.0-compatible cleaning or NLP preprocessing transformation.
    Always operates on a copy and never mutates the caller's DataFrame.
    """
    out = df.copy()
    col = params.get("column")

    if op == "filter_rows":
        if col not in out.columns:
            return out
        operator = str(params.get("operator", "eq")).lower()
        mode = str(params.get("mode", "keep")).lower()
        raw_val = params.get("value", "")
        s = out[col]

        if operator == "is_null":
            mask = s.isna()
        elif operator == "not_null":
            mask = s.notna()
        elif operator in ("gt", "gte", "lt", "lte"):
            try:
                threshold = float(raw_val)
            except (TypeError, ValueError):
                return out
            num_s = pd.to_numeric(s, errors="coerce")
            if operator == "gt":
                mask = (num_s > threshold).fillna(False)
            elif operator == "gte":
                mask = (num_s >= threshold).fillna(False)
            elif operator == "lt":
                mask = (num_s < threshold).fillna(False)
            else:
                mask = (num_s <= threshold).fillna(False)
        elif operator in ("eq", "neq"):
            matched_numeric = False
            if _is_real_numeric_dtype(s):
                try:
                    num_target = float(raw_val)
                    eq_mask = (pd.to_numeric(s, errors="coerce") == num_target).fillna(False)
                    matched_numeric = True
                except (TypeError, ValueError):
                    eq_mask = pd.Series(False, index=out.index)
            if not matched_numeric:
                target_str = str(raw_val).strip().lower()
                eq_mask = s.astype("string").str.strip().str.lower().eq(target_str).fillna(False)
            mask = eq_mask if operator == "eq" else ~eq_mask
        elif operator in ("contains", "not_contains"):
            needle = str(raw_val)
            contains_mask = s.astype("string").str.contains(needle, case=False, na=False, regex=False)
            mask = contains_mask if operator == "contains" else ~contains_mask
        else:
            return out

        final_mask = mask if mode == "keep" else ~mask
        return out.loc[final_mask.to_numpy(dtype=bool)].reset_index(drop=True)

    if op == "drop_missing_rows":
        if not col or col == "__all__":
            out = out.dropna(how="any").reset_index(drop=True)
        elif col in out.columns:
            out = out.dropna(subset=[col]).reset_index(drop=True)
        return out

    if op == "impute_missing":
        if col not in out.columns:
            return out
        method = str(params.get("method", "median")).lower()
        s = out[col]
        if method == "ffill":
            out[col] = s.ffill()
            return out
        if method == "bfill":
            out[col] = s.bfill()
            return out
        if method == "constant":
            fill_val = params.get("value", "")
            if _is_real_numeric_dtype(s):
                try:
                    fval = float(fill_val)
                    if not np.isfinite(fval):
                        raise ValueError("non-finite")
                    if fval.is_integer() and pd.api.types.is_integer_dtype(s):
                        out[col] = s.fillna(int(fval))
                    elif not fval.is_integer() and pd.api.types.is_integer_dtype(s):
                        out[col] = s.astype("float64").fillna(fval)
                    else:
                        out[col] = s.fillna(fval)
                    return out
                except (TypeError, ValueError):
                    out[col] = s.astype("string").fillna(str(fill_val))
                    return out
            out[col] = s.fillna(str(fill_val))
            return out
        if method == "mode":
            modes = s.dropna().mode()
            if len(modes) > 0:
                out[col] = s.fillna(modes.iloc[0])
            return out

        num_s = pd.to_numeric(s, errors="coerce")
        valid_num = num_s.dropna()
        if len(valid_num) == 0:
            return out
        stat_val = float(valid_num.median() if method == "median" else valid_num.mean())
        if _is_real_numeric_dtype(s):
            filled = num_s.fillna(stat_val)
            if bool((filled % 1 == 0).all()):
                out[col] = filled.astype("int64")
            else:
                out[col] = filled
        else:
            out[col] = num_s.fillna(stat_val)
        return out

    if op == "drop_duplicates":
        subset = params.get("subset")
        keep = params.get("keep", "first")
        if keep not in ("first", "last"):
            keep = "first"
        if isinstance(subset, str):
            subset = [subset] if subset and subset != "__all__" else None
        if isinstance(subset, list):
            subset = [c for c in subset if c in out.columns]
            if not subset:
                subset = None
        out = out.drop_duplicates(subset=subset, keep=keep).reset_index(drop=True)
        return out

    if op == "handle_outliers":
        if col not in out.columns:
            return out
        num_s = pd.to_numeric(out[col], errors="coerce")
        valid = num_s.dropna()
        if len(valid) < 4:
            return out
        method = str(params.get("method", "iqr")).lower()
        action = str(params.get("action", "winsorize")).lower()

        if method == "zscore":
            mean_v = float(valid.mean())
            std_v = float(valid.std())
            if std_v == 0 or np.isnan(std_v):
                return out
            low = mean_v - 3.0 * std_v
            high = mean_v + 3.0 * std_v
        else:
            q1 = float(valid.quantile(0.25))
            q3 = float(valid.quantile(0.75))
            iqr = q3 - q1
            if iqr == 0:
                return out
            low = q1 - 1.5 * iqr
            high = q3 + 1.5 * iqr

        if action == "remove":
            mask = num_s.isna() | ((num_s >= low) & (num_s <= high))
            out = out.loc[mask].reset_index(drop=True)
        else:
            clipped = num_s.clip(lower=low, upper=high)
            if pd.api.types.is_integer_dtype(out[col]) and not pd.api.types.is_bool_dtype(out[col]) and not clipped.isna().any():
                out[col] = clipped.round().astype("int64")
            else:
                out[col] = clipped
        return out

    if op == "trim_whitespace":
        collapse_internal = bool(params.get("collapse_internal", True))
        targets = (
            [c for c in out.columns if is_text_series(out[c])]
            if (not col or col == "__all_str__")
            else ([col] if col in out.columns else [])
        )
        for c in targets:
            if is_text_series(out[c]):
                if collapse_internal:
                    out[c] = out[c].map(
                        lambda v: _MULTI_SPACE_RE.sub(" ", v).strip() if isinstance(v, str) else v
                    )
                else:
                    out[c] = out[c].map(lambda v: v.strip() if isinstance(v, str) else v)
        return out

    if op == "string_length":
        if col not in out.columns:
            return out
        target_col = str(params.get("output_column") or "").strip() or f"{col}_len"
        out[target_col] = pd.Series(
            [pd.NA if pd.isna(v) else len(str(v)) for v in out[col].tolist()],
            index=out.index,
            dtype="Int64",
        )
        return out

    if op == "change_case":
        if col not in out.columns or not is_text_series(out[col]):
            return out
        case_type = str(params.get("case_type", "title")).lower()
        if case_type == "lower":
            out[col] = out[col].map(lambda v: v.lower() if isinstance(v, str) else v)
        elif case_type == "upper":
            out[col] = out[col].map(lambda v: v.upper() if isinstance(v, str) else v)
        else:
            out[col] = out[col].map(lambda v: v.title() if isinstance(v, str) else v)
        return out

    if op == "parse_currency":
        if col not in out.columns:
            return out
        parsed = parse_currency_series(out[col])
        non_null = parsed.dropna()
        if len(non_null) > 0 and parsed.isna().sum() == 0 and bool((non_null % 1 == 0).all()):
            out[col] = parsed.astype("int64")
        else:
            out[col] = parsed
        return out

    if op == "standardize_date":
        if col not in out.columns:
            return out
        out[col] = pd.Series(
            standardize_date_values(out[col].tolist(), keep_invalid=True),
            index=out.index,
        )
        return out

    if op == "replace_text":
        find_str = str(params.get("find", ""))
        replace_str = str(params.get("replace", ""))
        use_regex = bool(params.get("regex", False))
        pattern = validate_regex_pattern(find_str) if (use_regex and find_str != "") else None
        if col not in out.columns or find_str == "":
            return out
        if pattern is not None:
            out[col] = out[col].map(lambda v: pattern.sub(replace_str, v) if isinstance(v, str) else v)
        else:
            out[col] = out[col].map(lambda v: v.replace(find_str, replace_str) if isinstance(v, str) else v)
        return out

    if op == "snake_case_headers":
        used: set[str] = set()
        new_cols: list[str] = []
        for c in out.columns:
            base = _to_snake_case(str(c))
            cand = base
            suffix = 2
            while cand in used:
                cand = f"{base}_{suffix}"
                suffix += 1
            used.add(cand)
            new_cols.append(cand)
        out.columns = new_cols
        return out

    if op == "rename_column":
        new_name = str(params.get("new_name", "")).strip()
        if col in out.columns and new_name and new_name not in out.columns:
            out = out.rename(columns={col: new_name})
        return out

    if op == "cast_type":
        if col not in out.columns:
            return out
        target = str(params.get("target_type", "str")).lower()
        if target == "int":
            num_s = pd.to_numeric(out[col], errors="coerce")
            if num_s.isna().any():
                out[col] = num_s.round().astype("Int64")
            else:
                out[col] = num_s.round().astype("int64")
        elif target == "float":
            out[col] = pd.to_numeric(out[col], errors="coerce").astype("float64")
        elif target == "str":
            out[col] = out[col].map(lambda v: None if pd.isna(v) else str(v))
        elif target == "datetime":
            iso_vals = standardize_date_values(out[col].tolist(), keep_invalid=False)
            out[col] = pd.to_datetime(iso_vals, format="%Y-%m-%d", errors="coerce")
        elif target == "bool":

            def _to_bool(v: Any) -> Any:
                if v is None or pd.isna(v):
                    return pd.NA
                if isinstance(v, (bool, np.bool_)):
                    return bool(v)
                if isinstance(v, (int, float, np.integer, np.floating)):
                    if v == 1:
                        return True
                    if v == 0:
                        return False
                    return pd.NA
                s_val = str(v).strip().lower()
                if s_val in _BOOL_TRUTHY:
                    return True
                if s_val in _BOOL_FALSY:
                    return False
                return pd.NA

            out[col] = pd.Series([_to_bool(v) for v in out[col].tolist()], index=out.index, dtype="boolean")
        return out

    if op == "drop_column":
        if col in out.columns and len(out.columns) > 1:
            out = out.drop(columns=[col])
        return out

    if op == "split_column":
        if col not in out.columns:
            return out
        delim = str(params.get("delimiter", ","))
        if delim == "":
            return out
        max_splits = max(1, min(5, int(params.get("max_splits", 1))))
        prefix = str(params.get("prefix") or "").strip() or str(col)
        num_parts = max_splits + 1
        split_rows: list[list[Any]] = []
        for v in out[col].tolist():
            if pd.isna(v):
                split_rows.append([None] * num_parts)
            else:
                parts = [p.strip() for p in str(v).split(delim, max_splits)]
                if len(parts) < num_parts:
                    parts.extend([None] * (num_parts - len(parts)))
                split_rows.append(parts[:num_parts])
        for part_idx in range(num_parts):
            out[f"{prefix}_{part_idx + 1}"] = [row[part_idx] for row in split_rows]
        return out

    if op == "merge_columns":
        second_col = str(params.get("second_column") or "").strip()
        if col not in out.columns or not second_col or second_col not in out.columns:
            return out
        sep = str(params.get("separator", " "))
        target_col = str(params.get("output_column") or "").strip() or f"{col}_{second_col}"
        merged_vals: list[Any] = []
        for a, b in zip(out[col].tolist(), out[second_col].tolist()):
            parts = []
            if not pd.isna(a) and str(a) != "":
                parts.append(str(a))
            if not pd.isna(b) and str(b) != "":
                parts.append(str(b))
            merged_vals.append(sep.join(parts) if parts else None)
        out[target_col] = merged_vals
        return out

    # --- NLP Preprocessing Operations (with optional output_column) ---
    if op == "nlp_case_folding":
        if col not in out.columns:
            return out
        target_col = _resolve_target_column(col, params)
        out[target_col] = out[col].map(lambda v: v.lower().strip() if isinstance(v, str) else v)
        return out

    if op == "nlp_cleansing":
        if col not in out.columns:
            return out
        target_col = _resolve_target_column(col, params)
        rm_url_html = bool(params.get("remove_urls_html", True))
        rm_punct = bool(params.get("remove_punctuation", True))
        rm_nums = bool(params.get("remove_numbers", False))
        norm_ws = bool(params.get("normalize_whitespace", True))

        def _cleanse(v: Any) -> Any:
            if not isinstance(v, str):
                return v
            s_val = _MOJIBAKE_RE.sub(" ", v)
            if rm_url_html:
                s_val = _HTML_TAG_RE.sub(" ", s_val)
                s_val = _HTML_ENTITY_RE.sub(" ", s_val)
                s_val = _URL_RE.sub(" ", s_val)
            if rm_punct:
                s_val = _PUNCT_SYM_RE.sub(" ", s_val)
            if rm_nums:
                s_val = _DIGITS_RE.sub(" ", s_val)
            if norm_ws:
                s_val = _MULTI_SPACE_RE.sub(" ", s_val).strip()
            return s_val

        out[target_col] = out[col].map(_cleanse)
        return out

    if op == "nlp_stopwords":
        if col not in out.columns:
            return out
        target_col = _resolve_target_column(col, params)
        lang_mode = str(params.get("language", "en")).lower()
        if lang_mode == "id":
            stop_set = STOPWORDS_ID
        elif lang_mode == "both":
            stop_set = STOPWORDS_ID | STOPWORDS_EN
        else:
            stop_set = STOPWORDS_EN

        def _remove_sw(v: Any) -> Any:
            if not isinstance(v, str):
                return v
            tokens = v.split()
            kept = [
                tok
                for tok in tokens
                if tok.strip(".,!?;:()[]{}\"'`~-").lower() not in stop_set
            ]
            return " ".join(kept)

        out[target_col] = out[col].map(_remove_sw)
        return out

    if op == "nlp_tokenize":
        if col not in out.columns:
            return out
        target_col = _resolve_target_column(col, params)
        min_len = max(1, int(params.get("min_token_len", 2)))

        def _tok_filter(v: Any) -> Any:
            if not isinstance(v, str):
                return v
            tokens = [tok for tok in _WORD_TOKEN_RE.findall(v) if len(tok) >= min_len]
            return " ".join(tokens)

        out[target_col] = out[col].map(_tok_filter)
        return out

    return out


def prepare_for_parquet(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    for col in out.columns:
        s = out[col]
        if s.dtype == object:
            out[col] = s.map(lambda v: None if pd.isna(v) else str(v)).astype("string")
    return out
