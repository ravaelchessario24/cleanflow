from __future__ import annotations

import json
import math
from typing import Any

from app.engine.transformers import STOPWORDS_EN, STOPWORDS_ID


def _q(val: str) -> str:
    return json.dumps(val)


def _target_col(col: str, params: dict[str, Any]) -> str:
    custom = str(params.get("output_column") or "").strip()
    return custom if custom else col


def _format_set_literal(name: str, words: frozenset[str]) -> list[str]:
    sorted_words = sorted(words)
    lines = [f"{name} = {{"]
    chunk_size = 10
    for i in range(0, len(sorted_words), chunk_size):
        chunk = ", ".join(json.dumps(w) for w in sorted_words[i : i + chunk_size])
        lines.append(f"    {chunk},")
    lines.append("}")
    return lines


def _step_comment(op: str, params: dict[str, Any], lang: str) -> str:
    col = str(params.get("column") or "")
    is_id = lang == "id"

    if op == "filter_rows":
        op_code = str(params.get("operator", "eq"))
        mode = str(params.get("mode", "keep"))
        val = str(params.get("value", ""))
        verb = ("Pertahankan" if mode == "keep" else "Hapus") if is_id else ("Keep" if mode == "keep" else "Drop")
        if op_code in ("is_null", "not_null"):
            return f"{verb} baris saat {col} {op_code}" if is_id else f"{verb} rows where {col} {op_code}"
        return f"{verb} baris saat {col} {op_code} {val}" if is_id else f"{verb} rows where {col} {op_code} {val}"

    if op == "drop_missing_rows":
        if not col or col == "__all__":
            return "Hapus baris yang memiliki nilai kosong" if is_id else "Drop rows with missing values"
        return f"Hapus baris kosong pada {col}" if is_id else f"Drop rows with nulls in {col}"

    if op == "impute_missing":
        method = params.get("method", "median")
        return f"Imputasi nilai kosong: {col} ({method})" if is_id else f"Impute missing values: {col} ({method})"

    if op == "drop_duplicates":
        subset = params.get("subset")
        keep = params.get("keep", "first")
        if subset and subset != "__all__":
            cols_txt = ", ".join(subset) if isinstance(subset, list) else str(subset)
            return f"Deduplikasi pada {cols_txt} (keep={keep})" if is_id else f"Drop duplicates on {cols_txt} (keep={keep})"
        return f"Hapus baris duplikat identik (keep={keep})" if is_id else f"Drop exact duplicate rows (keep={keep})"

    if op == "handle_outliers":
        method = str(params.get("method", "iqr")).upper()
        action = params.get("action", "winsorize")
        return f"Tangani outlier {method} pada {col} ({action})" if is_id else f"Handle {method} outliers on {col} ({action})"

    if op == "trim_whitespace":
        if not col or col == "__all_str__":
            return "Rapikan spasi berlebih pada semua kolom teks" if is_id else "Trim and normalize spaces on all text columns"
        return f"Rapikan spasi berlebih pada {col}" if is_id else f"Trim and normalize spaces on {col}"

    if op == "string_length":
        tgt_len = str(params.get("output_column") or "").strip() or f"{col}_len"
        return f"Hitung panjang karakter {col} -> {tgt_len}" if is_id else f"Compute character length of {col} -> {tgt_len}"

    if op == "split_column":
        prefix = str(params.get("prefix") or "").strip() or col
        return f"Pecah kolom {col} menjadi {prefix}_1, ..." if is_id else f"Split column {col} into {prefix}_1, ..."

    if op == "merge_columns":
        sec = str(params.get("second_column") or "")
        tgt_m = str(params.get("output_column") or "").strip() or f"{col}_{sec}"
        return f"Gabungkan {col} + {sec} -> {tgt_m}" if is_id else f"Merge {col} + {sec} -> {tgt_m}"

    if op == "change_case":
        ct = params.get("case_type", "title")
        return f"Normalisasi kapitalisasi: {col} ({ct})" if is_id else f"Normalize text case: {col} ({ct})"

    if op == "parse_currency":
        return f"Konversi string numerik/mata uang ke angka: {col}" if is_id else f"Parse numeric/currency string: {col}"

    if op == "standardize_date":
        return f"Standarisasi tanggal ke ISO YYYY-MM-DD: {col}" if is_id else f"Standardize dates to ISO YYYY-MM-DD: {col}"

    if op == "replace_text":
        return f"Substitusi teks pada {col}" if is_id else f"Find and replace text in {col}"

    if op == "snake_case_headers":
        return "Konversi seluruh nama kolom ke snake_case" if is_id else "Convert all column headers to snake_case"

    if op == "rename_column":
        return f"Ubah nama kolom {col} -> {params.get('new_name', '')}" if is_id else f"Rename column {col} -> {params.get('new_name', '')}"

    if op == "cast_type":
        return f"Konversi tipe data {col} -> {params.get('target_type', 'str')}" if is_id else f"Cast {col} -> {params.get('target_type', 'str')}"

    if op == "drop_column":
        return f"Hapus kolom {col}" if is_id else f"Drop column {col}"

    tgt = _target_col(col, params)
    dest_suffix = f" -> {tgt}" if tgt != col else ""

    if op == "nlp_case_folding":
        return f"NLP case folding (huruf kecil): {col}{dest_suffix}" if is_id else f"NLP case folding (lowercase): {col}{dest_suffix}"

    if op == "nlp_cleansing":
        return f"NLP text cleansing: {col}{dest_suffix}" if is_id else f"NLP text cleansing: {col}{dest_suffix}"

    if op == "nlp_stopwords":
        lm = str(params.get("language", "en")).upper()
        return f"NLP hapus stopword ({lm}): {col}{dest_suffix}" if is_id else f"NLP stopword removal ({lm}): {col}{dest_suffix}"

    if op == "nlp_tokenize":
        ml = int(params.get("min_token_len", 2))
        return f"NLP filter token (panjang >= {ml}): {col}{dest_suffix}" if is_id else f"NLP token length filter (>= {ml} chars): {col}{dest_suffix}"

    return op


def _step_code(op: str, params: dict[str, Any]) -> list[str]:
    col = str(params.get("column") or "")

    if op == "filter_rows":
        c = _q(col)
        operator = str(params.get("operator", "eq")).lower()
        mode = str(params.get("mode", "keep")).lower()
        raw_val = params.get("value", "")

        if operator == "is_null":
            expr = f"df[{c}].isna()"
        elif operator == "not_null":
            expr = f"df[{c}].notna()"
        elif operator in ("gt", "gte", "lt", "lte"):
            sym = {"gt": ">", "gte": ">=", "lt": "<", "lte": "<="}[operator]
            try:
                num_v = float(raw_val)
            except (TypeError, ValueError):
                return []
            if not math.isfinite(num_v):
                return []
            expr = f'(pd.to_numeric(df[{c}], errors="coerce") {sym} {num_v}).fillna(False)'
        elif operator in ("eq", "neq"):
            str_expr = f'df[{c}].astype("string").str.strip().str.lower().eq({_q(str(raw_val).strip().lower())}).fillna(False)'
            num_v: float | None = None
            if str(raw_val).strip() != "":
                try:
                    parsed = float(raw_val)
                    if math.isfinite(parsed):
                        num_v = parsed
                except (TypeError, ValueError):
                    num_v = None
            if num_v is not None:
                eq_expr = (
                    f'(pd.to_numeric(df[{c}], errors="coerce") == {num_v}).fillna(False) '
                    f"if (pd.api.types.is_numeric_dtype(df[{c}]) and not pd.api.types.is_bool_dtype(df[{c}])) "
                    f"else {str_expr}"
                )
            else:
                eq_expr = str_expr
            expr = eq_expr if operator == "eq" else f"~({eq_expr})"
        elif operator in ("contains", "not_contains"):
            base = f'df[{c}].astype("string").str.contains({_q(str(raw_val))}, case=False, na=False, regex=False)'
            expr = base if operator == "contains" else f"~({base})"
        else:
            return []

        return [
            f"_mask = ({expr}).fillna(False).to_numpy(dtype=bool)",
            "df = df.loc[_mask].reset_index(drop=True)" if mode == "keep" else "df = df.loc[~_mask].reset_index(drop=True)",
        ]

    if op == "drop_missing_rows":
        if not col or col == "__all__":
            return ["df = df.dropna().reset_index(drop=True)"]
        return [f"df = df.dropna(subset=[{_q(col)}]).reset_index(drop=True)"]

    if op == "impute_missing":
        method = str(params.get("method", "median")).lower()
        c = _q(col)
        if method == "ffill":
            return [f"df[{c}] = df[{c}].ffill()"]
        if method == "bfill":
            return [f"df[{c}] = df[{c}].bfill()"]
        if method == "constant":
            raw_fill = str(params.get("value", ""))
            num_fill: float | None = None
            if raw_fill.strip() != "":
                try:
                    parsed = float(raw_fill)
                    if math.isfinite(parsed):
                        num_fill = parsed
                except (TypeError, ValueError):
                    num_fill = None
            if num_fill is not None:
                if num_fill.is_integer():
                    int_lit = int(num_fill)
                    return [
                        f"if pd.api.types.is_numeric_dtype(df[{c}]) and not pd.api.types.is_bool_dtype(df[{c}]):",
                        f"    df[{c}] = df[{c}].fillna({int_lit})",
                        "else:",
                        f"    df[{c}] = df[{c}].fillna({_q(raw_fill)})",
                    ]
                return [
                    f"if pd.api.types.is_numeric_dtype(df[{c}]) and not pd.api.types.is_bool_dtype(df[{c}]):",
                    f'    df[{c}] = (df[{c}].astype("float64") if pd.api.types.is_integer_dtype(df[{c}]) else df[{c}]).fillna({num_fill})',
                    "else:",
                    f"    df[{c}] = df[{c}].fillna({_q(raw_fill)})",
                ]
            return [
                f"if pd.api.types.is_numeric_dtype(df[{c}]) and not pd.api.types.is_bool_dtype(df[{c}]):",
                f'    df[{c}] = df[{c}].astype("string").fillna({_q(raw_fill)})',
                "else:",
                f"    df[{c}] = df[{c}].fillna({_q(raw_fill)})",
            ]
        if method == "mode":
            return [
                f"_modes = df[{c}].dropna().mode()",
                "if len(_modes) > 0:",
                f"    df[{c}] = df[{c}].fillna(_modes.iloc[0])",
            ]
        stat_fn = "mean" if method == "mean" else "median"
        return [
            f'_num = pd.to_numeric(df[{c}], errors="coerce")',
            "if _num.notna().any():",
            f"    _filled = _num.fillna(float(_num.{stat_fn}()))",
            f'    df[{c}] = _filled.astype("int64") if (pd.api.types.is_numeric_dtype(df[{c}]) and not pd.api.types.is_bool_dtype(df[{c}]) and bool((_filled % 1 == 0).all())) else _filled',
        ]

    if op == "drop_duplicates":
        subset = params.get("subset")
        keep = params.get("keep", "first")
        if keep not in ("first", "last"):
            keep = "first"
        if isinstance(subset, str) and subset and subset != "__all__":
            subset = [subset]
        if isinstance(subset, list) and subset:
            return [f"df = df.drop_duplicates(subset={json.dumps(subset)}, keep={_q(keep)}).reset_index(drop=True)"]
        return [f"df = df.drop_duplicates(keep={_q(keep)}).reset_index(drop=True)"]

    if op == "handle_outliers":
        c = _q(col)
        method = str(params.get("method", "iqr")).lower()
        action = str(params.get("action", "winsorize")).lower()
        lines: list[str] = [
            f'_num = pd.to_numeric(df[{c}], errors="coerce")',
            "_valid = _num.dropna()",
            "if len(_valid) >= 4:",
        ]
        if method == "zscore":
            lines.append("    mean_v, std_v = float(_valid.mean()), float(_valid.std())")
            lines.append("    if pd.notna(std_v) and std_v > 0:")
            lines.append("        lower_b, upper_b = mean_v - 3.0 * std_v, mean_v + 3.0 * std_v")
        else:
            lines.append("    q1, q3 = float(_valid.quantile(0.25)), float(_valid.quantile(0.75))")
            lines.append("    iqr = q3 - q1")
            lines.append("    if iqr > 0:")
            lines.append("        lower_b, upper_b = q1 - 1.5 * iqr, q3 + 1.5 * iqr")

        if action == "remove":
            lines.append("        df = df[_num.isna() | _num.between(lower_b, upper_b)].reset_index(drop=True)")
        else:
            lines.append("        _clipped = _num.clip(lower=lower_b, upper=upper_b)")
            lines.append(
                f'        df[{c}] = _clipped.round().astype("int64") if (pd.api.types.is_integer_dtype(df[{c}]) and not pd.api.types.is_bool_dtype(df[{c}]) and not _clipped.isna().any()) else _clipped'
            )
        return lines

    if op == "trim_whitespace":
        collapse_internal = bool(params.get("collapse_internal", True))
        if not col or col == "__all_str__":
            if collapse_internal:
                return [
                    'for c in df.select_dtypes(include=["object", "string"]).columns:',
                    '    df[c] = df[c].map(lambda v: re.sub(r"\\s+", " ", v).strip() if isinstance(v, str) else v)',
                ]
            return [
                'for c in df.select_dtypes(include=["object", "string"]).columns:',
                "    df[c] = df[c].map(lambda v: v.strip() if isinstance(v, str) else v)",
            ]
        c = _q(col)
        if collapse_internal:
            return [f'df[{c}] = df[{c}].map(lambda v: re.sub(r"\\s+", " ", v).strip() if isinstance(v, str) else v)']
        return [f"df[{c}] = df[{c}].map(lambda v: v.strip() if isinstance(v, str) else v)"]

    if op == "string_length":
        c = _q(col)
        tgt_len = _q(str(params.get("output_column") or "").strip() or f"{col}_len")
        return [f'df[{tgt_len}] = df[{c}].map(lambda v: pd.NA if pd.isna(v) else len(str(v))).astype("Int64")']

    if op == "change_case":
        c = _q(col)
        ct = str(params.get("case_type", "title")).lower()
        fn = "lower" if ct == "lower" else ("upper" if ct == "upper" else "title")
        return [f"df[{c}] = df[{c}].map(lambda v: v.{fn}() if isinstance(v, str) else v)"]

    if op == "parse_currency":
        c = _q(col)
        return [
            f'_parsed = pd.Series([parse_numeric_value(v) for v in df[{c}].tolist()], index=df.index, dtype="float64")',
            f'df[{c}] = _parsed.astype("int64") if (len(_parsed) > 0 and _parsed.notna().all() and bool((_parsed % 1 == 0).all())) else _parsed',
        ]

    if op == "standardize_date":
        c = _q(col)
        return [f"df[{c}] = standardize_date_series(df[{c}], keep_invalid=True)"]

    if op == "replace_text":
        c = _q(col)
        find_raw = str(params.get("find", ""))
        if find_raw == "":
            return []
        find_s = _q(find_raw)
        repl_s = _q(str(params.get("replace", "")))
        if params.get("regex"):
            return [
                f"_rx = re.compile({find_s})",
                f"df[{c}] = df[{c}].map(lambda v: _rx.sub({repl_s}, v) if isinstance(v, str) else v)",
            ]
        return [f"df[{c}] = df[{c}].map(lambda v: v.replace({find_s}, {repl_s}) if isinstance(v, str) else v)"]

    if op == "snake_case_headers":
        return ["df.columns = _snake_case_columns(df.columns)"]

    if op == "rename_column":
        new_name = str(params.get("new_name", "")).strip()
        if not new_name:
            return []
        return [
            f"if {_q(col)} in df.columns and {_q(new_name)} not in df.columns:",
            f"    df = df.rename(columns={{{_q(col)}: {_q(new_name)}}})",
        ]

    if op == "cast_type":
        c = _q(col)
        target = str(params.get("target_type", "str")).lower()
        if target == "int":
            return [
                f'_num = pd.to_numeric(df[{c}], errors="coerce")',
                f'df[{c}] = _num.round().astype("Int64") if _num.isna().any() else _num.round().astype("int64")',
            ]
        if target == "float":
            return [f'df[{c}] = pd.to_numeric(df[{c}], errors="coerce").astype("float64")']
        if target == "datetime":
            return [f'df[{c}] = pd.to_datetime(standardize_date_series(df[{c}], keep_invalid=False), format="%Y-%m-%d", errors="coerce")']
        if target == "bool":
            return [f'df[{c}] = pd.Series([_to_bool_value(v) for v in df[{c}].tolist()], index=df.index, dtype="boolean")']
        return [f"df[{c}] = df[{c}].map(lambda v: None if pd.isna(v) else str(v))"]

    if op == "drop_column":
        return [
            f"if {_q(col)} in df.columns and len(df.columns) > 1:",
            f"    df = df.drop(columns=[{_q(col)}])",
        ]

    if op == "split_column":
        c = _q(col)
        delim_raw = str(params.get("delimiter", ","))
        if delim_raw == "":
            return []
        delim = _q(delim_raw)
        max_splits = max(1, min(5, int(params.get("max_splits", 1))))
        prefix = str(params.get("prefix") or "").strip() or col
        num_parts = max_splits + 1
        return [
            f"_split_parts = [([None] * {num_parts}) if pd.isna(v) else ([p.strip() for p in str(v).split({delim}, {max_splits})] + [None] * {num_parts})[:{num_parts}] for v in df[{c}].tolist()]",
            f"for _i in range({num_parts}):",
            f'    df[{_q(prefix)} + f"_{{_i + 1}}"] = [_r[_i] for _r in _split_parts]',
        ]

    if op == "merge_columns":
        c1 = _q(col)
        sec = str(params.get("second_column") or "").strip()
        if not sec:
            return []
        c2 = _q(sec)
        sep = _q(str(params.get("separator", " ")))
        tgt_m = _q(str(params.get("output_column") or "").strip() or f"{col}_{sec}")
        return [
            f"df[{tgt_m}] = [",
            f"    {sep}.join(str(x) for x in (a, b) if not pd.isna(x) and str(x) != '') or None",
            f"    for a, b in zip(df[{c1}].tolist(), df[{c2}].tolist())",
            "]",
        ]

    tgt = _q(_target_col(col, params))
    src = _q(col)

    if op == "nlp_case_folding":
        return [f"df[{tgt}] = df[{src}].map(lambda v: v.lower().strip() if isinstance(v, str) else v)"]

    if op == "nlp_cleansing":
        lines = [
            f's_nlp = df[{src}].astype("string")',
            's_nlp = s_nlp.str.replace(r"(?i)(?:\\ufffd|ï¿½|ï\\s*½)+", " ", regex=True)',
        ]
        if params.get("remove_urls_html", True):
            lines.append('s_nlp = s_nlp.str.replace(r"<[^>]+>", " ", regex=True)')
            lines.append('s_nlp = s_nlp.str.replace(r"&[a-zA-Z0-9#]+;", " ", regex=True)')
            lines.append('s_nlp = s_nlp.str.replace(r"(?i)https?://\\S+|www\\.\\S+", " ", regex=True)')
        if params.get("remove_punctuation", True):
            lines.append('s_nlp = s_nlp.str.replace(r"[^a-zA-Z0-9\\s]", " ", regex=True)')
        if params.get("remove_numbers", False):
            lines.append('s_nlp = s_nlp.str.replace(r"\\d+", " ", regex=True)')
        if params.get("normalize_whitespace", True):
            lines.append('s_nlp = s_nlp.str.replace(r"\\s+", " ", regex=True).str.strip()')
        lines.append(f"df[{tgt}] = s_nlp")
        return lines

    if op == "nlp_stopwords":
        lm = str(params.get("language", "en")).lower()
        sw_var = "STOPWORDS_ID | STOPWORDS_EN" if lm == "both" else ("STOPWORDS_ID" if lm == "id" else "STOPWORDS_EN")
        return [
            f"_sw = {sw_var}",
            f'df[{tgt}] = df[{src}].map(lambda v: " ".join(w for w in v.split() if w.strip(".,!?;:()[]{{}}\\\"\'`~-").lower() not in _sw) if isinstance(v, str) else v)',
        ]

    if op == "nlp_tokenize":
        min_len = max(1, int(params.get("min_token_len", 2)))
        return [
            f'df[{tgt}] = df[{src}].map(lambda v: " ".join(w for w in re.findall(r"\\b\\w+\\b", v) if len(w) >= {min_len}) if isinstance(v, str) else v)'
        ]

    return []


def generate_pandas_script(
    meta: dict[str, Any],
    steps: list[dict[str, Any]],
    lang: str = "en",
    sheet_pipelines: dict[str, list[dict[str, Any]]] | None = None,
) -> str:
    filename = str(meta.get("filename", "dataset.csv"))
    file_type = str(meta.get("file_type", "csv")).lower()
    delimiter = str(meta.get("delimiter", ","))
    encoding = str(meta.get("encoding", "utf-8"))
    sheet_name = meta.get("sheet_name")
    sheet_mode = str(meta.get("sheet_mode", "single") or "single").lower()
    has_header = bool(meta.get("has_header", True))

    is_multi_tabs = file_type == "xlsx" and sheet_mode == "tabs" and bool(sheet_pipelines)
    is_multi_concat = file_type == "xlsx" and sheet_mode == "concat"

    if is_multi_tabs and sheet_pipelines is not None:
        all_active_steps = [
            s
            for s_list in sheet_pipelines.values()
            for s in s_list
            if s.get("enabled", True)
        ]
    else:
        all_active_steps = [s for s in steps if s.get("enabled", True)]

    active_steps = [s for s in steps if s.get("enabled", True)]
    uses_parse = any(s.get("op") == "parse_currency" for s in all_active_steps)
    uses_date = any(
        s.get("op") == "standardize_date"
        or (s.get("op") == "cast_type" and str((s.get("params") or {}).get("target_type", "")).lower() == "datetime")
        for s in all_active_steps
    )
    uses_bool = any(
        s.get("op") == "cast_type" and str((s.get("params") or {}).get("target_type", "")).lower() == "bool"
        for s in all_active_steps
    )
    uses_snake = any(s.get("op") == "snake_case_headers" for s in all_active_steps)
    uses_re = (
        uses_parse
        or uses_date
        or uses_snake
        or any(s.get("op") == "nlp_tokenize" for s in all_active_steps)
        or any(
            s.get("op") == "replace_text"
            and bool((s.get("params") or {}).get("regex", False))
            and str((s.get("params") or {}).get("find", "")) != ""
            for s in all_active_steps
        )
        or any(
            s.get("op") == "trim_whitespace" and bool((s.get("params") or {}).get("collapse_internal", True))
            for s in all_active_steps
        )
    )
    sw_langs = {
        str((s.get("params") or {}).get("language", "en")).lower()
        for s in all_active_steps
        if s.get("op") == "nlp_stopwords"
    }
    needs_sw_id = "id" in sw_langs or "both" in sw_langs
    needs_sw_en = "en" in sw_langs or "both" in sw_langs

    lines: list[str] = ["# pandas>=3.0"]
    if uses_date:
        lines.append("from datetime import date, datetime")
    if uses_parse:
        lines.append("import math")
    if uses_re:
        lines.append("import re")
    lines.append("import pandas as pd")
    lines.append("")

    if uses_parse:
        lines.extend(
            [
                "def parse_numeric_value(val):",
                "    if val is None or pd.isna(val):",
                "        return None",
                "    if isinstance(val, (int, float)) and not isinstance(val, bool):",
                "        fval = float(val)",
                "        return fval if math.isfinite(fval) else None",
                "    raw = str(val).strip()",
                "    if not raw:",
                "        return None",
                '    cleaned = re.sub(r"(?i)(Rp\\.?|IDR|USD|EUR|GBP|\\$|€|£|\\s)", "", raw)',
                '    if "." in cleaned and "," in cleaned:',
                '        cleaned = cleaned.replace(".", "").replace(",", ".") if cleaned.rfind(",") > cleaned.rfind(".") else cleaned.replace(",", "")',
                '    elif "." in cleaned and re.match(r"^[+-]?\\d{1,3}(?:\\.\\d{3})+$", cleaned):',
                '        cleaned = cleaned.replace(".", "")',
                '    elif "," in cleaned:',
                '        cleaned = cleaned.replace(",", "") if re.match(r"^[+-]?\\d{1,3}(?:,\\d{3})+$", cleaned) else cleaned.replace(",", ".")',
                "    try:",
                "        num = float(cleaned)",
                "        return num if math.isfinite(num) else None",
                "    except ValueError:",
                "        return None",
                "",
            ]
        )

    if uses_date:
        lines.extend(
            [
                '_YMD_DATE_RE = re.compile(r"^(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})(?:[T\\s]\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\.\\d+)?(?:Z|[+-]\\d{2}:?\\d{2})?)?$")',
                '_SL_DATE_RE = re.compile(r"^(\\d{1,2})[-/](\\d{1,2})[-/](\\d{4})(?:[T\\s]\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\.\\d+)?(?:Z|[+-]\\d{2}:?\\d{2})?)?$")',
                '_D_MON_Y_RE = re.compile(r"^(\\d{1,2})[\\s-]+([A-Za-z]+)[\\s-]+(\\d{4})$")',
                '_MON_D_Y_RE = re.compile(r"^([A-Za-z]+)\\s+(\\d{1,2}),?\\s+(\\d{4})$")',
                '_MONTH_MAP = {"jan": 1, "january": 1, "januari": 1, "feb": 2, "february": 2, "februari": 2, "mar": 3, "march": 3, "maret": 3, "apr": 4, "april": 4, "may": 5, "mei": 5, "jun": 6, "june": 6, "juni": 6, "jul": 7, "july": 7, "juli": 7, "aug": 8, "august": 8, "agu": 8, "agustus": 8, "sep": 9, "sept": 9, "september": 9, "oct": 10, "october": 10, "okt": 10, "oktober": 10, "nov": 11, "november": 11, "dec": 12, "december": 12, "des": 12, "desember": 12}',
                "",
                "def _valid_ymd(y, mo, d):",
                "    if y < 1000 or y > 9999:",
                "        return None",
                "    try:",
                '        return datetime(y, mo, d).strftime("%Y-%m-%d")',
                "    except ValueError:",
                "        return None",
                "",
                "def standardize_date_series(series, keep_invalid=True):",
                "    values = series.tolist()",
                "    dmy_hits = 0",
                "    mdy_hits = 0",
                "    for val in values:",
                "        if val is None or pd.isna(val) or isinstance(val, (bool, int, float, pd.Timestamp, datetime, date)):",
                "            continue",
                "        m = _SL_DATE_RE.match(str(val).strip())",
                "        if not m:",
                "            continue",
                "        a, b = int(m.group(1)), int(m.group(2))",
                "        if a > 12 and 1 <= b <= 12:",
                "            dmy_hits += 1",
                "        elif 1 <= a <= 12 and b > 12:",
                "            mdy_hits += 1",
                "    prefer_mdy = mdy_hits > dmy_hits",
                "    out_vals = []",
                "    for val in values:",
                "        if val is None or pd.isna(val):",
                "            out_vals.append(None)",
                "            continue",
                "        if isinstance(val, (pd.Timestamp, datetime, date)):",
                '            out_vals.append(val.strftime("%Y-%m-%d"))',
                "            continue",
                "        if isinstance(val, (bool, int, float)):",
                "            out_vals.append(val if keep_invalid else None)",
                "            continue",
                "        raw = str(val).strip()",
                "        if not raw:",
                "            out_vals.append(None)",
                "            continue",
                "        iso = None",
                "        m = _YMD_DATE_RE.match(raw)",
                "        if m:",
                "            iso = _valid_ymd(int(m.group(1)), int(m.group(2)), int(m.group(3)))",
                "        else:",
                "            m = _SL_DATE_RE.match(raw)",
                "            if m:",
                "                a, b, y = int(m.group(1)), int(m.group(2)), int(m.group(3))",
                "                mo, d = (a, b) if prefer_mdy else (b, a)",
                "                iso = _valid_ymd(y, mo, d)",
                "            else:",
                "                m = _D_MON_Y_RE.match(raw)",
                "                if m and m.group(2).lower() in _MONTH_MAP:",
                "                    iso = _valid_ymd(int(m.group(3)), _MONTH_MAP[m.group(2).lower()], int(m.group(1)))",
                "                else:",
                "                    m = _MON_D_Y_RE.match(raw)",
                "                    if m and m.group(1).lower() in _MONTH_MAP:",
                "                        iso = _valid_ymd(int(m.group(3)), _MONTH_MAP[m.group(1).lower()], int(m.group(2)))",
                "        out_vals.append(iso if iso is not None else (val if keep_invalid else None))",
                "    return pd.Series(out_vals, index=series.index)",
                "",
            ]
        )

    if uses_bool:
        lines.extend(
            [
                '_BOOL_TRUTHY = {"true", "1", "yes", "y", "ya", "t"}',
                '_BOOL_FALSY = {"false", "0", "no", "n", "tidak", "f"}',
                "",
                "def _to_bool_value(val):",
                "    if val is None or pd.isna(val):",
                "        return pd.NA",
                "    if isinstance(val, bool):",
                "        return val",
                "    if isinstance(val, (int, float)):",
                "        return True if val == 1 else (False if val == 0 else pd.NA)",
                "    s_val = str(val).strip().lower()",
                "    if s_val in _BOOL_TRUTHY:",
                "        return True",
                "    if s_val in _BOOL_FALSY:",
                "        return False",
                "    return pd.NA",
                "",
            ]
        )

    if uses_snake:
        lines.extend(
            [
                "def _snake_case_columns(cols):",
                "    used = set()",
                "    out = []",
                "    for c in cols:",
                "        s = str(c).strip()",
                '        s = re.sub(r"([a-z0-9])([A-Z])", r"\\1_\\2", s)',
                '        s = re.sub(r"[^a-zA-Z0-9]+", "_", s)',
                '        base = re.sub(r"_+", "_", s).strip("_").lower() or "column"',
                "        cand = base",
                "        n = 2",
                "        while cand in used:",
                '            cand = f"{base}_{n}"',
                "            n += 1",
                "        used.add(cand)",
                "        out.append(cand)",
                "    return out",
                "",
            ]
        )

    if needs_sw_id:
        lines.extend(_format_set_literal("STOPWORDS_ID", STOPWORDS_ID))
        lines.append("")
    if needs_sw_en:
        lines.extend(_format_set_literal("STOPWORDS_EN", STOPWORDS_EN))
        lines.append("")

    if is_multi_tabs and sheet_pipelines is not None:
        hdr_arg = "" if has_header else ", header=None"
        load_comment = (
            "# Muat seluruh sheet workbook Excel"
            if lang == "id"
            else "# Load all sheets from the Excel workbook"
        )
        lines.extend(
            [
                load_comment,
                f"sheets = pd.read_excel({_q(filename)}, sheet_name=None, engine=\"openpyxl\"{hdr_arg})",
                "sheets = {name: frame.dropna(how=\"all\").reset_index(drop=True) for name, frame in sheets.items() if not frame.dropna(how=\"all\").empty}",
            ]
        )
        if not has_header:
            lines.extend(
                [
                    "for _name, _frame in sheets.items():",
                    '    _frame.columns = [f"col_{i + 1}" for i in range(len(_frame.columns))]',
                ]
            )
        for s_name, s_steps in sheet_pipelines.items():
            s_active = [s for s in s_steps if s.get("enabled", True)]
            if not s_active:
                continue
            lines.append("")
            lines.append(f"# --- Sheet: {s_name} ---")
            lines.append(f"df = sheets[{_q(s_name)}]")
            for step in s_active:
                op = str(step.get("op", ""))
                params = step.get("params") or {}
                comment = _step_comment(op, params, lang)
                code_lines = _step_code(op, params)
                if code_lines:
                    lines.append(f"# {comment}")
                    lines.extend(code_lines)
            lines.append(f"sheets[{_q(s_name)}] = df")

        lines.append("")
        out_comment = (
            "# Ekspor seluruh sheet bersih ke satu workbook Excel"
            if lang == "id"
            else "# Export all cleaned sheets into one Excel workbook"
        )
        lines.extend(
            [
                out_comment,
                'with pd.ExcelWriter("cleaned_workbook.xlsx", engine="openpyxl") as writer:',
                "    for _sheet_name, _frame in sheets.items():",
                "        _frame.to_excel(writer, sheet_name=str(_sheet_name)[:31], index=False)",
                "",
            ]
        )
        return "\n".join(lines)

    if is_multi_concat:
        hdr_arg = "" if has_header else ", header=None"
        concat_comment = (
            "# Muat seluruh sheet Excel dan gabungkan vertikal dengan kolom _sheet_name"
            if lang == "id"
            else "# Load all Excel sheets and combine vertically with a _sheet_name column"
        )
        lines.extend(
            [
                concat_comment,
                f'_raw_sheets = pd.read_excel({_q(filename)}, sheet_name=None, engine="openpyxl"{hdr_arg})',
                "_frames = []",
                "for _sname, _sdf in _raw_sheets.items():",
                '    _sdf = _sdf.dropna(how="all").reset_index(drop=True)',
                "    if _sdf.empty:",
                "        continue",
            ]
        )
        if not has_header:
            lines.append('    _sdf.columns = [f"col_{i + 1}" for i in range(len(_sdf.columns))]')
        lines.extend(
            [
                '    if "_sheet_name" in _sdf.columns:',
                '        _sdf = _sdf.rename(columns={"_sheet_name": "_sheet_name_2"})',
                '    _sdf.insert(0, "_sheet_name", str(_sname))',
                "    _frames.append(_sdf)",
                "df = pd.concat(_frames, ignore_index=True, sort=False)",
            ]
        )
    elif file_type == "xlsx":
        sheet_arg = f", sheet_name={_q(str(sheet_name))}" if sheet_name else ""
        hdr_arg = "" if has_header else ", header=None"
        lines.append(f"df = pd.read_excel({_q(filename)}{sheet_arg}{hdr_arg})")
    else:
        sep_arg = f", sep={_q(delimiter)}" if delimiter != "," else ""
        enc_arg = (
            f", encoding={_q(encoding)}"
            if encoding not in ("utf-8", "utf-8-sig")
            else ', encoding="utf-8", encoding_errors="replace"'
        )
        hdr_arg = "" if has_header else ", header=None"
        lines.append(f"df = pd.read_csv({_q(filename)}{sep_arg}{enc_arg}{hdr_arg}, low_memory=False)")

    for step in active_steps:
        op = str(step.get("op", ""))
        params = step.get("params") or {}
        comment = _step_comment(op, params, lang)
        code_lines = _step_code(op, params)
        if code_lines:
            lines.append("")
            lines.append(f"# {comment}")
            lines.extend(code_lines)

    lines.append("")
    out_comment = "# Ekspor dataset bersih" if lang == "id" else "# Export cleaned dataset"
    lines.append(out_comment)
    lines.append('df.to_csv("cleaned_output.csv", index=False)')
    lines.append("")
    return "\n".join(lines)
