from __future__ import annotations

import json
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
        if subset:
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
            expr = f"(pd.to_numeric(df[{c}], errors=\"coerce\") {sym} {num_v}).fillna(False)"
        elif operator in ("eq", "neq"):
            try:
                num_v = float(raw_val)
                eq_expr = f'(pd.to_numeric(df[{c}], errors="coerce") == {num_v}).fillna(False) if pd.api.types.is_numeric_dtype(df[{c}]) else df[{c}].astype("string").str.strip().str.lower().eq({_q(str(raw_val).strip().lower())}).fillna(False)'
            except (TypeError, ValueError):
                eq_expr = f'df[{c}].astype("string").str.strip().str.lower().eq({_q(str(raw_val).strip().lower())}).fillna(False)'
            expr = eq_expr if operator == "eq" else f"~({eq_expr})"
        elif operator in ("contains", "not_contains"):
            base = f'df[{c}].astype("string").str.contains({_q(str(raw_val))}, case=False, na=False, regex=False)'
            expr = base if operator == "contains" else f"~({base})"
        else:
            return []

        return [
            f"_mask = {expr}",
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
            return [f"df[{c}] = df[{c}].fillna({_q(str(params.get('value', '')))})"]
        if method == "mode":
            return [f"df[{c}] = df[{c}].fillna(df[{c}].mode().iloc[0])"]
        if method == "mean":
            return [f"df[{c}] = df[{c}].fillna(pd.to_numeric(df[{c}], errors=\"coerce\").mean())"]
        return [f"df[{c}] = df[{c}].fillna(pd.to_numeric(df[{c}], errors=\"coerce\").median())"]

    if op == "drop_duplicates":
        subset = params.get("subset")
        keep = params.get("keep", "first")
        if isinstance(subset, str) and subset != "__all__":
            subset = [subset]
        if isinstance(subset, list) and subset:
            return [f"df = df.drop_duplicates(subset={json.dumps(subset)}, keep={_q(keep)}).reset_index(drop=True)"]
        return [f"df = df.drop_duplicates(keep={_q(keep)}).reset_index(drop=True)"]

    if op == "handle_outliers":
        c = _q(col)
        method = str(params.get("method", "iqr")).lower()
        action = str(params.get("action", "winsorize")).lower()
        lines: list[str] = []
        if method == "zscore":
            lines.append(f"mean_v, std_v = df[{c}].mean(), df[{c}].std()")
            lines.append("lower_b, upper_b = mean_v - 3 * std_v, mean_v + 3 * std_v")
        else:
            lines.append(f"q1, q3 = df[{c}].quantile(0.25), df[{c}].quantile(0.75)")
            lines.append("iqr = q3 - q1")
            lines.append("lower_b, upper_b = q1 - 1.5 * iqr, q3 + 1.5 * iqr")
        if action == "remove":
            lines.append(f"df = df[df[{c}].isna() | df[{c}].between(lower_b, upper_b)].reset_index(drop=True)")
        else:
            lines.append(f"df[{c}] = df[{c}].clip(lower=lower_b, upper=upper_b)")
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
                "    df[c] = df[c].str.strip()",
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
            f"_parsed = pd.Series([parse_numeric_value(v) for v in df[{c}].tolist()], index=df.index, dtype=\"float64\")",
            'df[' + c + '] = _parsed.astype("int64") if (_parsed.notna().all() and (_parsed % 1 == 0).all()) else _parsed',
        ]

    if op == "standardize_date":
        c = _q(col)
        return [f'df[{c}] = pd.to_datetime(df[{c}], dayfirst=True, format="mixed", errors="coerce").dt.strftime("%Y-%m-%d")']

    if op == "replace_text":
        c = _q(col)
        find_s = _q(str(params.get("find", "")))
        repl_s = _q(str(params.get("replace", "")))
        regex_flag = "True" if params.get("regex") else "False"
        return [f'df[{c}] = df[{c}].astype("string").str.replace({find_s}, {repl_s}, regex={regex_flag})']

    if op == "snake_case_headers":
        return [
            "df.columns = (",
            "    df.columns.astype(str).str.strip()",
            '    .str.replace(r"([a-z0-9])([A-Z])", r"\\1_\\2", regex=True)',
            '    .str.replace(r"[^a-zA-Z0-9]+", "_", regex=True)',
            '    .str.strip("_").str.lower()',
            ")",
        ]

    if op == "rename_column":
        return [f"df = df.rename(columns={{{_q(col)}: {_q(str(params.get('new_name', '')))}}})"]

    if op == "cast_type":
        c = _q(col)
        target = str(params.get("target_type", "str")).lower()
        if target == "int":
            return [f'df[{c}] = pd.to_numeric(df[{c}], errors="coerce").round().astype("Int64")']
        if target == "float":
            return [f'df[{c}] = pd.to_numeric(df[{c}], errors="coerce").astype("float64")']
        if target == "datetime":
            return [f'df[{c}] = pd.to_datetime(df[{c}], dayfirst=True, errors="coerce")']
        if target == "bool":
            return [f'df[{c}] = df[{c}].astype("boolean")']
        return [f'df[{c}] = df[{c}].astype("string")']

    if op == "drop_column":
        return [f"df = df.drop(columns=[{_q(col)}])"]

    if op == "split_column":
        c = _q(col)
        delim = _q(str(params.get("delimiter", ",")))
        max_splits = max(1, min(5, int(params.get("max_splits", 1))))
        prefix = str(params.get("prefix") or "").strip() or col
        num_parts = max_splits + 1
        return [
            f"_split_parts = [([None] * {num_parts}) if pd.isna(v) else ([p.strip() for p in str(v).split({delim}, {max_splits})] + [None] * {num_parts})[:{num_parts}] for v in df[{c}].tolist()]",
            f"for _i in range({num_parts}):",
            f'    df[f"{prefix}_{{_i + 1}}"] = [_r[_i] for _r in _split_parts]',
        ]

    if op == "merge_columns":
        c1 = _q(col)
        sec = str(params.get("second_column") or "").strip()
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
            's_nlp = s_nlp.str.replace("\\ufffd", " ", regex=False)',
            's_nlp = s_nlp.str.replace(r"(?i)(?:ï¿½|ï\\s*½)+", " ", regex=True)',
        ]
        if params.get("remove_urls_html", True):
            lines.append('s_nlp = s_nlp.str.replace(r"<[^>]+>|&[a-zA-Z0-9#]+;|https?://\\S+|www\\.\\S+", " ", regex=True)')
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
            f'_sw = {sw_var}',
            f'df[{tgt}] = df[{src}].map(lambda v: " ".join(w for w in v.split() if w.strip(".,!?;:()[]{{}}\\\"\'`~-").lower() not in _sw) if isinstance(v, str) else v)',
        ]

    if op == "nlp_tokenize":
        min_len = max(1, int(params.get("min_token_len", 2)))
        return [
            f'df[{tgt}] = df[{src}].map(lambda v: " ".join(w for w in re.findall(r"\\b\\w+\\b", v) if len(w) >= {min_len}) if isinstance(v, str) else v)'
        ]

    return []


def generate_pandas_script(meta: dict[str, Any], steps: list[dict[str, Any]], lang: str = "en") -> str:
    filename = str(meta.get("filename", "dataset.csv"))
    file_type = str(meta.get("file_type", "csv")).lower()
    delimiter = str(meta.get("delimiter", ","))
    encoding = str(meta.get("encoding", "utf-8"))
    sheet_name = meta.get("sheet_name")
    has_header = bool(meta.get("has_header", True))

    active_steps = [s for s in steps if s.get("enabled", True)]
    uses_parse = any(s.get("op") == "parse_currency" for s in active_steps)
    uses_re = (
        uses_parse
        or any(s.get("op") == "nlp_tokenize" for s in active_steps)
        or any(
            s.get("op") == "trim_whitespace" and bool((s.get("params") or {}).get("collapse_internal", True))
            for s in active_steps
        )
    )
    sw_langs = {
        str((s.get("params") or {}).get("language", "en")).lower()
        for s in active_steps
        if s.get("op") == "nlp_stopwords"
    }
    needs_sw_id = "id" in sw_langs or "both" in sw_langs
    needs_sw_en = "en" in sw_langs or "both" in sw_langs

    lines: list[str] = ["# pandas>=3.0"]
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

    if needs_sw_id:
        lines.extend(_format_set_literal("STOPWORDS_ID", STOPWORDS_ID))
        lines.append("")
    if needs_sw_en:
        lines.extend(_format_set_literal("STOPWORDS_EN", STOPWORDS_EN))
        lines.append("")

    if file_type in ("xlsx", "xls"):
        sheet_arg = f", sheet_name={_q(str(sheet_name))}" if sheet_name else ""
        hdr_arg = "" if has_header else ", header=None"
        lines.append(f"df = pd.read_excel({_q(filename)}{sheet_arg}{hdr_arg})")
    else:
        sep_arg = f", sep={_q(delimiter)}" if delimiter != "," else ""
        enc_arg = f", encoding={_q(encoding)}" if encoding not in ("utf-8", "utf-8-sig") else ', encoding="utf-8", encoding_errors="replace"'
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
