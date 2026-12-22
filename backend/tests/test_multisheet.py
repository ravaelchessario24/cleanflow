from __future__ import annotations

import io
import json
import os
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.api import routes
from app.engine.ingestion import ALL_SHEETS_CONCAT, ALL_SHEETS_TABS
from app.main import app
from app.storage import SessionStore


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, SessionStore]:
    temp_store = SessionStore(base_dir=tmp_path / "sessions", max_cache_entries=12, ttl_hours=24)
    monkeypatch.setattr(routes, "store", temp_store)
    return TestClient(app), temp_store


def _make_workbook_bytes(sheets: dict[str, pd.DataFrame]) -> bytes:
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        for name, df in sheets.items():
            df.to_excel(writer, sheet_name=name, index=False)
    return buf.getvalue()


def test_multisheet_tabs_mode_workflow_export_and_codegen_exec(
    isolated_env: tuple[TestClient, SessionStore],
    tmp_path: Path,
) -> None:
    client, temp_store = isolated_env
    hdr = {"X-Client-ID": "multisheet_tabs_user"}

    orders_df = pd.DataFrame(
        {
            "order_id": ["ORD-1", "ORD-1", "ORD-2"],
            "city": [" jakarta ", " jakarta ", "BANDUNG"],
            "amount": ["Rp 150.000", "Rp 150.000", "Rp 220.000"],
        }
    )
    customers_df = pd.DataFrame(
        {
            "cust_id": ["C-1", "C-2"],
            "name": ["  Budi Santoso ", "Siti Aminah  "],
            "joined": ["14/05/2025", "2025-05-15"],
        }
    )
    empty_df = pd.DataFrame()

    xlsx_bytes = _make_workbook_bytes(
        {"Orders": orders_df, "Customers": customers_df, "EmptyNotes": empty_df}
    )

    # Inspect sheets reports all tabs
    ins = client.post(
        "/api/inspect-sheets",
        headers=hdr,
        files={
            "file": (
                "sales_book.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert ins.status_code == 200
    assert ins.json()["sheets"] == ["Orders", "Customers", "EmptyNotes"]

    # Upload with __all_tabs__
    up = client.post(
        "/api/sessions/upload",
        headers=hdr,
        files={
            "file": (
                "sales_book.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        data={
            "delimiter": "auto",
            "sheet_name": ALL_SHEETS_TABS,
            "has_header": "true",
            "lang": "en",
            "page_size": "15",
        },
    )
    assert up.status_code == 200
    body = up.json()
    sid = body["meta"]["session_id"]
    assert body["meta"]["sheet_mode"] == "tabs"
    assert body["meta"]["sheet_name"] == "Orders"
    assert body["meta"]["available_sheets"] == ["Orders", "Customers"]
    assert [s["name"] for s in body["sheet_summaries"]] == ["Orders", "Customers"]
    assert body["sheet_summaries"][0]["row_count"] == 3
    assert body["sheet_summaries"][1]["row_count"] == 2

    # Clean Orders sheet independently
    orders_steps = [
        {"op": "drop_duplicates", "params": {"subset": None, "keep": "first"}, "enabled": True},
        {"op": "trim_whitespace", "params": {"column": "city"}, "enabled": True},
        {"op": "change_case", "params": {"column": "city", "case_type": "title"}, "enabled": True},
        {"op": "parse_currency", "params": {"column": "amount"}, "enabled": True},
    ]
    put_orders = client.put(
        f"/api/sessions/{sid}/pipeline?sheet=Orders&page_size=15",
        headers=hdr,
        json={"steps": orders_steps},
    )
    assert put_orders.status_code == 200
    assert put_orders.json()["profile"]["row_count"] == 2
    assert put_orders.json()["sheet_summaries"][0]["step_count"] == 4
    assert put_orders.json()["sheet_summaries"][1]["step_count"] == 0

    # Switch to Customers sheet and verify independent pipeline
    ws_cust = client.get(
        f"/api/sessions/{sid}/workspace?sheet=Customers&page_size=15",
        headers=hdr,
    )
    assert ws_cust.status_code == 200
    assert ws_cust.json()["meta"]["sheet_name"] == "Customers"
    assert ws_cust.json()["steps"] == []

    cust_steps = [
        {"op": "trim_whitespace", "params": {"column": "name"}, "enabled": True},
        {"op": "standardize_date", "params": {"column": "joined"}, "enabled": True},
    ]
    put_cust = client.put(
        f"/api/sessions/{sid}/pipeline?sheet=Customers&page_size=15",
        headers=hdr,
        json={"steps": cust_steps},
    )
    assert put_cust.status_code == 200
    assert put_cust.json()["sheet_summaries"][0]["step_count"] == 4
    assert put_cust.json()["sheet_summaries"][1]["step_count"] == 2

    # Verify per-sheet caching when switching tabs back and forth
    misses_before = temp_store.pipeline_cache_misses
    hits_before = temp_store.pipeline_cache_hits
    assert client.get(f"/api/sessions/{sid}/workspace?sheet=Orders", headers=hdr).status_code == 200
    assert client.get(f"/api/sessions/{sid}/workspace?sheet=Customers", headers=hdr).status_code == 200
    assert temp_store.pipeline_cache_misses == misses_before
    assert temp_store.pipeline_cache_hits > hits_before

    # Export multi-sheet .xlsx and verify both sheets are cleaned
    exp_xlsx = client.get(f"/api/sessions/{sid}/export?format=xlsx&sheet=Customers", headers=hdr)
    assert exp_xlsx.status_code == 200
    exported_sheets = pd.read_excel(io.BytesIO(exp_xlsx.content), sheet_name=None, engine="openpyxl")
    assert list(exported_sheets.keys()) == ["Orders", "Customers"]
    assert exported_sheets["Orders"]["city"].tolist() == ["Jakarta", "Bandung"]
    assert exported_sheets["Orders"]["amount"].tolist() == [150000, 220000]
    assert exported_sheets["Customers"]["name"].tolist() == ["Budi Santoso", "Siti Aminah"]
    assert exported_sheets["Customers"]["joined"].tolist() == ["2025-05-14", "2025-05-15"]

    # Export recipe JSON v2.1
    exp_json = client.get(f"/api/sessions/{sid}/export?format=json&sheet=Customers", headers=hdr)
    assert exp_json.status_code == 200
    recipe = exp_json.json()
    assert recipe["cleanflow_recipe_version"] == "2.1"
    assert recipe["sheet_mode"] == "tabs"
    assert recipe["active_sheet"] == "Customers"
    assert len(recipe["sheet_pipelines"]["Orders"]) == 4
    assert len(recipe["sheet_pipelines"]["Customers"]) == 2

    # Export .py script and execute it against the original .xlsx to prove 100% parity
    exp_py = client.get(f"/api/sessions/{sid}/export?format=py&sheet=Customers", headers=hdr)
    assert exp_py.status_code == 200
    script = exp_py.text
    assert 'sheet_name=None, engine="openpyxl"' in script
    assert "# --- Sheet: Orders ---" in script
    assert "# --- Sheet: Customers ---" in script
    assert 'pd.ExcelWriter("cleaned_workbook.xlsx"' in script

    exec_dir = tmp_path / "exec_tabs"
    exec_dir.mkdir()
    (exec_dir / "sales_book.xlsx").write_bytes(xlsx_bytes)
    prev_cwd = os.getcwd()
    try:
        os.chdir(exec_dir)
        ns: dict[str, object] = {}
        exec(compile(script, "<generated_tabs_pipeline>", "exec"), ns)
    finally:
        os.chdir(prev_cwd)

    rebuilt = pd.read_excel(exec_dir / "cleaned_workbook.xlsx", sheet_name=None, engine="openpyxl")
    assert list(rebuilt.keys()) == ["Orders", "Customers"]
    assert rebuilt["Orders"]["city"].tolist() == ["Jakarta", "Bandung"]
    assert rebuilt["Orders"]["amount"].tolist() == [150000, 220000]
    assert rebuilt["Customers"]["name"].tolist() == ["Budi Santoso", "Siti Aminah"]
    assert rebuilt["Customers"]["joined"].tolist() == ["2025-05-14", "2025-05-15"]


def test_multisheet_concat_mode_workflow_export_and_codegen_exec(
    isolated_env: tuple[TestClient, SessionStore],
    tmp_path: Path,
) -> None:
    client, _ = isolated_env
    hdr = {"X-Client-ID": "multisheet_concat_user"}

    q1 = pd.DataFrame(
        {
            "id": ["A1", "A2"],
            "region": [" jakarta ", "BANDUNG"],
            "sales": ["Rp 100.000", "Rp 250.000"],
        }
    )
    q2 = pd.DataFrame(
        {
            "id": ["B1", "B2"],
            "region": ["surabaya ", " Medan"],
            "sales": ["Rp 300.000", "Rp 400.000"],
            "discount": [10, 5],
        }
    )
    scratch = pd.DataFrame()

    xlsx_bytes = _make_workbook_bytes({"Q1": q1, "Q2": q2, "Scratch": scratch})

    up = client.post(
        "/api/sessions/upload",
        headers=hdr,
        files={
            "file": (
                "quarterly.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        data={
            "delimiter": "auto",
            "sheet_name": ALL_SHEETS_CONCAT,
            "has_header": "true",
            "lang": "en",
            "page_size": "15",
        },
    )
    assert up.status_code == 200
    body = up.json()
    sid = body["meta"]["session_id"]
    assert body["meta"]["sheet_mode"] == "concat"
    assert body["meta"]["available_sheets"] == ["Q1", "Q2"]
    cols = [c["name"] for c in body["profile"]["columns"]]
    assert cols == ["_sheet_name", "id", "region", "sales", "discount"]
    assert body["profile"]["row_count"] == 4

    steps = [
        {"op": "trim_whitespace", "params": {"column": "region"}, "enabled": True},
        {"op": "change_case", "params": {"column": "region", "case_type": "title"}, "enabled": True},
        {"op": "parse_currency", "params": {"column": "sales"}, "enabled": True},
    ]
    put = client.put(
        f"/api/sessions/{sid}/pipeline?page_size=15",
        headers=hdr,
        json={"steps": steps},
    )
    assert put.status_code == 200

    # Export .py and execute it against original workbook
    exp_py = client.get(f"/api/sessions/{sid}/export?format=py", headers=hdr)
    assert exp_py.status_code == 200
    script = exp_py.text
    assert 'pd.concat(_frames, ignore_index=True, sort=False)' in script
    assert '_sdf.insert(0, "_sheet_name", str(_sname))' in script

    exec_dir = tmp_path / "exec_concat"
    exec_dir.mkdir()
    (exec_dir / "quarterly.xlsx").write_bytes(xlsx_bytes)
    prev_cwd = os.getcwd()
    try:
        os.chdir(exec_dir)
        ns: dict[str, object] = {}
        exec(compile(script, "<generated_concat_pipeline>", "exec"), ns)
    finally:
        os.chdir(prev_cwd)

    rebuilt_df = pd.read_csv(exec_dir / "cleaned_output.csv")
    assert list(rebuilt_df.columns) == ["_sheet_name", "id", "region", "sales", "discount"]
    assert rebuilt_df["_sheet_name"].tolist() == ["Q1", "Q1", "Q2", "Q2"]
    assert rebuilt_df["region"].tolist() == ["Jakarta", "Bandung", "Surabaya", "Medan"]
    assert rebuilt_df["sales"].tolist() == [100000, 250000, 300000, 400000]
    assert pd.isna(rebuilt_df.loc[0, "discount"])
    assert rebuilt_df.loc[2, "discount"] == 10.0
