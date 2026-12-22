from __future__ import annotations

import csv
from pathlib import Path

import openpyxl
import pandas as pd


ALL_SHEETS_TABS = "__all_tabs__"
ALL_SHEETS_CONCAT = "__all_concat__"

DELIMITER_MAP: dict[str, str] = {
    "comma": ",",
    ",": ",",
    "semicolon": ";",
    ";": ";",
    "tab": "\t",
    "\t": "\t",
    "\\t": "\t",
    "pipe": "|",
    "|": "|",
}

NA_TOKENS: list[str] = ["", "NA", "N/A", "null", "NULL", "None", "nan", "NaN"]


def inspect_excel_sheets(file_path: Path) -> list[str]:
    wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
    try:
        return list(wb.sheetnames)
    finally:
        wb.close()


def _detect_csv_encoding(file_path: Path) -> tuple[str, str]:
    raw = file_path.read_bytes()
    has_bom = raw.startswith(b"\xef\xbb\xbf")
    try:
        raw.decode("utf-8-sig")
        return ("utf-8-sig" if has_bom else "utf-8"), "strict"
    except UnicodeDecodeError:
        pass

    # Distinguish mostly-UTF-8 files containing truncated/corrupted sequences
    # (e.g. scraped CSVs with literal EF BF BD replacement bytes) from genuine CP1252 files.
    literal_fffd = raw.count(b"\xef\xbf\xbd")
    replaced = raw.decode("utf-8", errors="replace")
    decode_errors = max(0, replaced.count("\ufffd") - literal_fffd)
    valid_utf8_non_ascii = sum(1 for ch in replaced if ord(ch) >= 128 and ch != "\ufffd")
    utf8_signals = literal_fffd + valid_utf8_non_ascii
    if literal_fffd >= 3 or (utf8_signals >= 3 and utf8_signals > decode_errors * 2):
        return ("utf-8-sig" if has_bom else "utf-8"), "replace"

    try:
        raw.decode("cp1252")
        return "cp1252", "strict"
    except UnicodeDecodeError:
        return "latin-1", "strict"


def _detect_csv_delimiter(file_path: Path, encoding: str) -> str:
    try:
        with file_path.open("r", encoding=encoding, errors="replace") as f:
            sample = f.read(8192)
        if not sample.strip():
            return ","
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        return dialect.delimiter
    except Exception:
        return ","


def _deduplicate_columns(raw_cols: list[object]) -> list[str]:
    seen: dict[str, int] = {}
    result: list[str] = []
    for idx, col in enumerate(raw_cols):
        name = str(col) if col is not None and str(col).strip() != "" else f"col_{idx + 1}"
        if name not in seen:
            seen[name] = 1
            result.append(name)
        else:
            seen[name] += 1
            result.append(f"{name}_{seen[name]}")
    return result


def sanitize_excel_sheet_name(name: str, used: set[str]) -> str:
    cleaned = "".join("_" if ch in '\\/?*[]:' else ch for ch in str(name)).strip() or "Sheet"
    base = cleaned[:31]
    cand = base
    n = 2
    while cand.lower() in used:
        suffix = f"_{n}"
        cand = f"{base[: 31 - len(suffix)]}{suffix}"
        n += 1
    used.add(cand.lower())
    return cand


def _finalize_excel_sheet_df(df: pd.DataFrame, has_header: bool) -> pd.DataFrame:
    df = df.dropna(how="all").reset_index(drop=True)
    if not has_header:
        df.columns = [f"col_{i + 1}" for i in range(len(df.columns))]
    else:
        df.columns = _deduplicate_columns(list(df.columns))
    return df


def load_excel_all_sheets(
    file_path: Path,
    has_header: bool = True,
) -> dict[str, pd.DataFrame]:
    header_arg = 0 if has_header else None
    raw_map = pd.read_excel(
        file_path,
        sheet_name=None,
        engine="openpyxl",
        header=header_arg,
        keep_default_na=True,
        na_values=NA_TOKENS,
    )
    out: dict[str, pd.DataFrame] = {}
    for sname, raw_df in raw_map.items():
        cleaned = _finalize_excel_sheet_df(raw_df, has_header)
        if len(cleaned) == 0 and len(cleaned.columns) == 0:
            continue
        if len(cleaned) == 0:
            continue
        out[str(sname)] = cleaned
    if not out:
        raise ValueError("Uploaded workbook contains no readable non-empty sheets.")
    return out


def combine_excel_sheets(sheets: dict[str, pd.DataFrame]) -> pd.DataFrame:
    frames: list[pd.DataFrame] = []
    ordered_cols: list[str] = ["_sheet_name"]
    seen_cols: set[str] = {"_sheet_name"}

    for sname, df in sheets.items():
        if len(df) == 0:
            continue
        frame = df.copy()
        if "_sheet_name" in frame.columns:
            renamed = _deduplicate_columns(["_sheet_name", *list(frame.columns)])
            frame.columns = renamed[1:]
        frame.insert(0, "_sheet_name", str(sname))
        for col in frame.columns:
            if col not in seen_cols:
                seen_cols.add(col)
                ordered_cols.append(col)
        frames.append(frame)

    if not frames:
        raise ValueError("Uploaded workbook contains no readable non-empty sheets.")

    combined = pd.concat(frames, ignore_index=True, sort=False)
    return combined[ordered_cols]


def load_dataframe(
    file_path: Path,
    file_type: str,
    delimiter: str = "auto",
    sheet_name: str | None = None,
    has_header: bool = True,
) -> tuple[pd.DataFrame, str, str | None, str]:
    ft = file_type.lower().lstrip(".")
    header_arg = 0 if has_header else None

    if ft == "csv":
        encoding, encoding_errors = _detect_csv_encoding(file_path)

        if delimiter == "auto" or not delimiter:
            resolved_delim = _detect_csv_delimiter(file_path, encoding)
        else:
            resolved_delim = DELIMITER_MAP.get(delimiter, ",")

        df = pd.read_csv(
            file_path,
            sep=resolved_delim,
            encoding=encoding,
            encoding_errors=encoding_errors,
            header=header_arg,
            keep_default_na=True,
            na_values=NA_TOKENS,
            skipinitialspace=False,
            low_memory=False,
        )
        if not has_header:
            df.columns = [f"col_{i + 1}" for i in range(len(df.columns))]
        else:
            df.columns = _deduplicate_columns(list(df.columns))
        return df, resolved_delim, None, encoding

    if ft == "xls":
        raise ValueError("Legacy .xls format is not supported. Please convert the workbook to .xlsx or .csv.")

    if ft == "xlsx":
        if sheet_name == ALL_SHEETS_CONCAT:
            all_sheets = load_excel_all_sheets(file_path, has_header=has_header)
            combined = combine_excel_sheets(all_sheets)
            return combined, ",", ALL_SHEETS_CONCAT, "utf-8"

        sheets = inspect_excel_sheets(file_path)
        resolved_sheet = sheet_name if sheet_name and sheet_name in sheets else (sheets[0] if sheets else None)
        df = pd.read_excel(
            file_path,
            sheet_name=resolved_sheet if resolved_sheet is not None else 0,
            engine="openpyxl",
            header=header_arg,
            keep_default_na=True,
            na_values=NA_TOKENS,
        )
        if not has_header:
            df.columns = [f"col_{i + 1}" for i in range(len(df.columns))]
        else:
            df.columns = _deduplicate_columns(list(df.columns))
        return df, ",", resolved_sheet, "utf-8"

    raise ValueError(f"Unsupported file format: {file_type}. Upload a .csv or .xlsx file.")
