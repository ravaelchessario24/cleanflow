from __future__ import annotations

import csv
from pathlib import Path

import openpyxl
import pandas as pd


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
