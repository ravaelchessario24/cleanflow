from __future__ import annotations

from pathlib import Path

import pandas as pd

from app.engine.codegen import generate_pandas_script
from app.engine.ingestion import inspect_excel_sheets, load_dataframe
from app.engine.pipeline import execute_pipeline
from app.engine.profiler import get_paginated_grid, profile_dataframe
from app.engine.recommender import build_safe_trim_steps, generate_suggestions
from app.engine.samples import generate_sample_file
from app.engine.transformers import apply_step, prepare_for_parquet


def test_late_cp1252_byte_decoding(tmp_path: Path) -> None:
    padding_rows = "\n".join(f"{i},Normal Product {i},100" for i in range(1500))
    csv_bytes = (
        b"id,product_name,price\n"
        + padding_rows.encode("utf-8")
        + b"\n9999,Na\xefve Cr\xe8me Serum 50ml,250\n"
    )
    assert len(csv_bytes) > 30_000
    f = tmp_path / "late_cp1252.csv"
    f.write_bytes(csv_bytes)

    df, delim, sheet, enc = load_dataframe(f, "csv")
    assert delim == ","
    assert sheet is None
    assert enc == "cp1252"
    assert len(df) == 1501
    assert "Crème" in str(df.iloc[-1]["product_name"])


def test_row_filter_search_sort_and_page_size() -> None:
    df = pd.DataFrame(
        {
            "product": ["Serum A", "Cream B", "Oil C", "Mask D", "Toner E"],
            "price": [150.0, 0.0, 450.0, -10.0, 220.0],
            "brand": ["Alpha", "Beta", "Alpha", "Gamma", None],
        }
    )

    # Filter rows: drop price <= 0
    filtered = apply_step(df, "filter_rows", {"column": "price", "operator": "lte", "value": "0", "mode": "drop"})
    assert len(filtered) == 3
    assert filtered["price"].min() == 150.0

    # Keep brand == alpha (case-insensitive)
    alpha_only = apply_step(filtered, "filter_rows", {"column": "brand", "operator": "eq", "value": "alpha", "mode": "keep"})
    assert len(alpha_only) == 2

    # Contains filter
    oil_only = apply_step(df, "filter_rows", {"column": "product", "operator": "contains", "value": "oil", "mode": "keep"})
    assert len(oil_only) == 1

    # Grid search + sort + custom page_size=2
    prof = profile_dataframe(df)
    grid_sorted = get_paginated_grid(df, prof, page=1, page_size=2, sort_by="price", sort_dir="desc")
    assert grid_sorted["page_size"] == 2
    assert grid_sorted["total_pages"] == 3
    assert grid_sorted["rows"][0]["cells"][1]["value"] == 450
    assert grid_sorted["rows"][1]["cells"][1]["value"] == 220

    grid_search = get_paginated_grid(df, prof, page=1, page_size=10, search="alpha")
    assert grid_search["filtered_rows"] == 2
    assert grid_search["total_rows"] == 5


def test_nlp_output_column_and_exact_codegen_execution_parity(tmp_path: Path) -> None:
    raw = pd.DataFrame(
        {
            "review_text": [
                "  <b>GREAT Serum!</b> Check https://shop.id/p1 for the best results in 2025!!! ",
                "Produk ini SANGAT bagus dan cocok untuk kulit kering, 100% original.",
                "Not bad at all, a bit pricey for 50ml bottle &amp; slow shipping.",
            ],
            "price_str": ["Rp 150.000", "Rp 220.500", "Rp 1.250.000"],
        }
    )
    csv_in = tmp_path / "parity_in.csv"
    raw.to_csv(csv_in, index=False)

    steps = [
        {"id": "1", "op": "parse_currency", "params": {"column": "price_str"}, "enabled": True},
        {"id": "2", "op": "filter_rows", "params": {"column": "price_str", "operator": "gte", "value": "150000", "mode": "keep"}, "enabled": True},
        {"id": "3", "op": "nlp_case_folding", "params": {"column": "review_text", "output_column": "review_clean"}, "enabled": True},
        {
            "id": "4",
            "op": "nlp_cleansing",
            "params": {
                "column": "review_clean",
                "output_column": "review_clean",
                "remove_urls_html": True,
                "remove_punctuation": True,
                "remove_numbers": True,
                "normalize_whitespace": True,
            },
            "enabled": True,
        },
        {"id": "5", "op": "nlp_stopwords", "params": {"column": "review_clean", "output_column": "review_clean", "language": "both"}, "enabled": True},
        {"id": "6", "op": "nlp_tokenize", "params": {"column": "review_clean", "output_column": "review_clean", "min_token_len": 3}, "enabled": True},
    ]

    cleaned_engine = execute_pipeline(raw, steps)
    # Original review_text column must remain preserved untouched while review_clean holds NLP output!
    assert "review_clean" in cleaned_engine.columns
    assert "<b>GREAT Serum!</b>" in cleaned_engine["review_text"].iloc[0]
    assert "<b>" not in cleaned_engine["review_clean"].iloc[0]

    # Execute generated .py script in an isolated namespace and verify 100% exact parity!
    code = generate_pandas_script(
        {"filename": str(csv_in), "file_type": "csv", "delimiter": ",", "encoding": "utf-8", "has_header": True},
        steps,
        lang="en",
    )
    out_csv = tmp_path / "parity_out.csv"
    runnable = code.replace('"cleaned_output.csv"', f'r"{out_csv}"')
    ns: dict[str, object] = {}
    exec(compile(runnable, "parity_script.py", "exec"), ns)
    script_df = ns["df"]
    assert isinstance(script_df, pd.DataFrame)
    assert script_df["review_clean"].tolist() == cleaned_engine["review_clean"].tolist()
    assert script_df["price_str"].tolist() == cleaned_engine["price_str"].tolist()


def test_broken_utf8_mojibake_url_and_text_profiling(tmp_path: Path) -> None:
    # Synthesize a portable UTF-8 CSV containing literal replacement bytes (EF BF BD),
    # valid UTF-8 non-ASCII characters, URL column, and free-text NLP columns.
    rows = [
        b"title-href,product_name,ingredients",
        b"https://shop.example.com/p/1,Hydrating Cr\xc3\xa8me Serum \xef\xbf\xbd 50ml daily moisturizer for dry skin,Aqua Glycerin Niacinamide Ceramide NP Tocopherol Panthenol",
        b"https://shop.example.com/p/2,Gentle Foaming Cleanser \xef\xbf\xbd sulfate free wash for sensitive skin,Aqua Cocamidopropyl Betaine Glycerin Sodium Hyaluronate Allantoin",
        b"https://shop.example.com/p/3,Brightening Vitamin C Essence \xef\xbf\xbd antioxidant glow serum 30ml,Aqua Ascorbic Acid Ferulic Acid Glycerin Propanediol Tocopherol",
        b"https://shop.example.com/p/4,Soothing Barrier Gel Cream \xef\xbf\xbd lightweight hydration formula 100ml,Aqua Centella Asiatica Extract Panthenol Madecassoside Squalane",
    ]
    csv_path = tmp_path / "synthetic_cosmetics.csv"
    csv_path.write_bytes(b"\n".join(rows) + b"\n")

    df, delim, _, enc = load_dataframe(csv_path, "csv")
    assert delim == ","
    assert enc == "utf-8"
    assert df.shape == (4, 3)
    # Ensure no cp1252 mojibake sequences were produced from broken UTF-8 bytes
    assert not df["product_name"].astype("string").str.contains("ï¿½", na=False).any()

    # NLP cleansing should strip unicode replacement chars cleanly
    cleaned = apply_step(
        df,
        "nlp_cleansing",
        {"column": "product_name", "remove_urls_html": True, "remove_punctuation": True, "normalize_whitespace": True},
    )
    assert not cleaned["product_name"].astype("string").str.contains("\ufffd|ï|½", regex=True, na=False).any()

    prof = profile_dataframe(df)
    col_map = {c["name"]: c for c in prof["columns"]}
    assert col_map["title-href"]["logical_type"] == "URL"
    assert col_map["product_name"]["logical_type"] == "TEXT"
    assert col_map["ingredients"]["logical_type"] == "TEXT"


def test_pipeline_step_diagnostics_missing_column_and_noop() -> None:
    from app.engine.pipeline import execute_pipeline_with_diagnostics

    df = pd.DataFrame({"city": ["Jakarta", "Bandung"], "price": [100, 200]})
    steps = [
        {"id": "s1", "op": "rename_column", "params": {"column": "city", "new_name": "kota"}, "enabled": True},
        {"id": "s2", "op": "change_case", "params": {"column": "city", "case_type": "upper"}, "enabled": True},
        {"id": "s3", "op": "trim_whitespace", "params": {"column": "kota"}, "enabled": True},
    ]
    cleaned, diags = execute_pipeline_with_diagnostics(df, steps)
    assert list(cleaned.columns) == ["kota", "price"]
    assert diags[0]["status"] == "ok"
    assert diags[1]["status"] == "warning"
    assert diags[1]["warning_code"] == "MISSING_COLUMN"
    assert diags[1]["available_columns"] == ["kota", "price"]
    assert diags[2]["status"] == "warning"
    assert diags[2]["warning_code"] == "NO_EFFECT"


def test_sample_hr_multisheet_xlsx_and_high_null_ratio(tmp_path: Path) -> None:
    path, filename, ftype = generate_sample_file("hr_employees", tmp_path)
    assert filename == "hr_employee_records.xlsx"
    sheets = inspect_excel_sheets(path)
    assert sheets == ["employees_q4", "department_budget"]

    df_emp, _, sheet_emp, _ = load_dataframe(path, ftype, sheet_name="employees_q4")
    assert sheet_emp == "employees_q4"
    assert df_emp.shape == (850, 9)

    prof = profile_dataframe(df_emp)
    sugs = generate_suggestions(df_emp, prof, prof)
    codes = {s["code"] for s in sugs}
    assert "NON_SNAKE_HEADERS" in codes
    assert "HIGH_NULL_RATIO" in codes
    assert isinstance(build_safe_trim_steps(prof), list)
    assert len(prepare_for_parquet(df_emp)) == 850


def test_excel_essentials_and_codegen_parity(tmp_path: Path) -> None:
    raw = pd.DataFrame(
        {
            "order_code": ["ORD-1001", "ORD-1002", None],
            "full_name": ["  Budi   Santoso ", "Siti    Aminah", "Dewi"],
            "city": ["Jakarta", "Bandung", None],
        }
    )
    csv_in = tmp_path / "excel_essentials.csv"
    raw.to_csv(csv_in, index=False)

    steps = [
        {"id": "1", "op": "trim_whitespace", "params": {"column": "full_name", "collapse_internal": True}, "enabled": True},
        {"id": "2", "op": "string_length", "params": {"column": "full_name", "output_column": "name_len"}, "enabled": True},
        {"id": "3", "op": "split_column", "params": {"column": "order_code", "delimiter": "-", "max_splits": 1, "prefix": "ord"}, "enabled": True},
        {"id": "4", "op": "merge_columns", "params": {"column": "full_name", "second_column": "city", "separator": " - ", "output_column": "customer_loc"}, "enabled": True},
    ]

    cleaned_engine = execute_pipeline(raw, steps)
    assert cleaned_engine["full_name"].tolist() == ["Budi Santoso", "Siti Aminah", "Dewi"]
    assert cleaned_engine["name_len"].tolist() == [12, 11, 4]
    assert cleaned_engine["ord_1"].tolist()[:2] == ["ORD", "ORD"]
    assert cleaned_engine["ord_2"].tolist()[:2] == ["1001", "1002"]
    assert pd.isna(cleaned_engine["ord_1"].iloc[2])
    assert cleaned_engine["customer_loc"].tolist() == ["Budi Santoso - Jakarta", "Siti Aminah - Bandung", "Dewi"]

    code = generate_pandas_script(
        {"filename": str(csv_in), "file_type": "csv", "delimiter": ",", "encoding": "utf-8", "has_header": True},
        steps,
        lang="id",
    )
    out_csv = tmp_path / "excel_out.csv"
    runnable = code.replace('"cleaned_output.csv"', f'r"{out_csv}"')
    ns: dict[str, object] = {}
    exec(compile(runnable, "excel_parity.py", "exec"), ns)
    script_df = ns["df"]
    assert isinstance(script_df, pd.DataFrame)
    assert script_df["full_name"].tolist() == cleaned_engine["full_name"].tolist()
    assert script_df["name_len"].tolist() == cleaned_engine["name_len"].tolist()
    assert script_df["ord_1"].isna().tolist() == cleaned_engine["ord_1"].isna().tolist()
    assert script_df["ord_2"].fillna("").tolist() == cleaned_engine["ord_2"].fillna("").tolist()
    assert script_df["customer_loc"].tolist() == cleaned_engine["customer_loc"].tolist()
