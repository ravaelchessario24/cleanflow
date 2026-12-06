from __future__ import annotations

import io
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.api import routes
from app.main import app
from app.storage import SessionStore


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, SessionStore]:
    temp_store = SessionStore(base_dir=tmp_path / "sessions", max_cache_entries=4, ttl_hours=24)
    monkeypatch.setattr(routes, "store", temp_store)
    return TestClient(app), temp_store


def test_cross_client_session_privacy_isolation(isolated_env: tuple[TestClient, SessionStore]) -> None:
    client, _ = isolated_env
    hdr_a = {"X-Client-ID": "browser_alice_001"}
    hdr_b = {"X-Client-ID": "browser_bob_002"}

    csv_bytes = b"sku,name,price\nA1,Serum,150\nA2,Cream,0\nA3,Toner,220\n"
    up = client.post(
        "/api/sessions/upload",
        headers=hdr_a,
        files={"file": ("alice_private.csv", csv_bytes, "text/csv")},
        data={"delimiter": "auto", "has_header": "true", "lang": "en", "page_size": "10"},
    )
    assert up.status_code == 200
    sid = up.json()["meta"]["session_id"]
    assert up.json()["grid"]["page_size"] == 10

    # Alice sees her session
    hist_a = client.get("/api/sessions", headers=hdr_a).json()
    assert len(hist_a) == 1
    assert hist_a[0]["filename"] == "alice_private.csv"

    # Bob MUST NOT see, read, export, or delete Alice's session
    assert client.get("/api/sessions", headers=hdr_b).json() == []
    assert client.get(f"/api/sessions/{sid}/workspace", headers=hdr_b).status_code == 404
    assert client.get(f"/api/sessions/{sid}/export?format=csv&client_id=browser_bob_002").status_code == 404
    assert client.delete(f"/api/sessions/{sid}", headers=hdr_b).status_code == 404

    # Alice can export with query client_id (direct browser download link)
    exp = client.get(f"/api/sessions/{sid}/export?format=csv&client_id=browser_alice_001")
    assert exp.status_code == 200
    assert b"Serum" in exp.content


def test_demo_load_search_sort_page_size_filter_and_ttl_cleanup(
    isolated_env: tuple[TestClient, SessionStore],
) -> None:
    client, temp_store = isolated_env
    hdr = {"X-Client-ID": "recruiter_001"}

    r = client.post("/api/sessions/sample", headers=hdr, json={"sample_id": "ecommerce_sales", "lang": "en", "page_size": 15})
    assert r.status_code == 200
    body = r.json()
    sid = body["meta"]["session_id"]
    assert body["grid"]["page_size"] == 15
    assert len(body["grid"]["rows"]) == 15

    # Search + custom page_size=10 + sort
    ws_s = client.get(
        f"/api/sessions/{sid}/workspace?page=1&page_size=10&search=Budi&sort_by=order_id&sort_dir=desc",
        headers=hdr,
    )
    assert ws_s.status_code == 200
    grid = ws_s.json()["grid"]
    assert grid["page_size"] == 10
    assert grid["filtered_rows"] < grid["total_rows"]
    assert grid["sort_by"] == "order_id"
    assert grid["sort_dir"] == "desc"

    # Apply Row Filter + NLP output_column pipeline
    steps = [
        {"op": "parse_currency", "params": {"column": "amount_idr"}, "enabled": True},
        {"op": "filter_rows", "params": {"column": "amount_idr", "operator": "gt", "value": "100000", "mode": "keep"}, "enabled": True},
        {"op": "nlp_case_folding", "params": {"column": "customer_name", "output_column": "customer_clean"}, "enabled": True},
    ]
    put = client.put(f"/api/sessions/{sid}/pipeline?page_size=15", headers=hdr, json={"steps": steps})
    assert put.status_code == 200
    cols = [c["name"] for c in put.json()["profile"]["columns"]]
    assert "customer_name" in cols
    assert "customer_clean" in cols
    assert put.json()["profile"]["row_count"] < 1240

    # Verify TTL cleanup deletes expired sessions older than 24h
    meta_path = temp_store.base_dir / sid / "meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    meta["updated_at"] = (datetime.now(timezone.utc) - timedelta(hours=30)).isoformat()
    meta_path.write_text(json.dumps(meta), encoding="utf-8")

    removed = temp_store.cleanup_expired_sessions(force=True)
    assert removed == 1
    assert client.get("/api/sessions", headers=hdr).json() == []


def test_invalid_regex_returns_400_and_never_corrupts_session(
    isolated_env: tuple[TestClient, SessionStore],
) -> None:
    client, _ = isolated_env
    hdr = {"X-Client-ID": "regex_tester"}

    csv_bytes = b"name,city\nBudi,Jakarta\nSiti,Bandung\n"
    up = client.post(
        "/api/sessions/upload",
        headers=hdr,
        files={"file": ("people.csv", csv_bytes, "text/csv")},
        data={"delimiter": "auto", "has_header": "true", "lang": "en", "page_size": "15"},
    )
    assert up.status_code == 200
    sid = up.json()["meta"]["session_id"]

    # Save a valid step first
    valid_put = client.put(
        f"/api/sessions/{sid}/pipeline",
        headers=hdr,
        json={"steps": [{"op": "change_case", "params": {"column": "city", "case_type": "upper"}, "enabled": True}]},
    )
    assert valid_put.status_code == 200
    assert len(valid_put.json()["steps"]) == 1

    # Attempt broken regex -> must return 400 Bad Request, NOT 500
    bad_put = client.put(
        f"/api/sessions/{sid}/pipeline",
        headers=hdr,
        json={
            "steps": [
                {"op": "change_case", "params": {"column": "city", "case_type": "upper"}, "enabled": True},
                {"op": "replace_text", "params": {"column": "city", "find": "[unclosed", "replace": "X", "regex": True}, "enabled": True},
            ]
        },
    )
    assert bad_put.status_code == 400
    assert "regular expression" in bad_put.json()["detail"].lower()

    # Attempt ReDoS nested quantifier regex -> must also return 400
    redos_put = client.put(
        f"/api/sessions/{sid}/pipeline",
        headers=hdr,
        json={
            "steps": [
                {"op": "replace_text", "params": {"column": "city", "find": "(a+)+", "replace": "X", "regex": True}, "enabled": True},
            ]
        },
    )
    assert redos_put.status_code == 400
    assert "unsafe" in redos_put.json()["detail"].lower()

    # Session on disk MUST remain completely intact and readable (HTTP 200 with the 1 previous valid step)
    ws = client.get(f"/api/sessions/{sid}/workspace", headers=hdr)
    assert ws.status_code == 200
    assert len(ws.json()["steps"]) == 1
    assert ws.json()["steps"][0]["op"] == "change_case"


def test_xls_rejected_early_in_upload_and_inspect_sheets(
    isolated_env: tuple[TestClient, SessionStore],
) -> None:
    client, _ = isolated_env
    hdr = {"X-Client-ID": "xls_tester"}
    fake_xls = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1legacy-xls-bytes"

    r_inspect = client.post(
        "/api/inspect-sheets",
        headers=hdr,
        files={"file": ("old_report.xls", fake_xls, "application/vnd.ms-excel")},
    )
    assert r_inspect.status_code == 400
    assert ".xls" in r_inspect.json()["detail"].lower()

    r_upload = client.post(
        "/api/sessions/upload",
        headers=hdr,
        files={"file": ("old_report.xls", fake_xls, "application/vnd.ms-excel")},
        data={"delimiter": "auto", "has_header": "true", "lang": "en", "page_size": "15"},
    )
    assert r_upload.status_code == 400
    assert ".xls" in r_upload.json()["detail"].lower()


def test_pipeline_cache_reuses_result_across_pagination_search_sort_and_reports_diagnostics(
    isolated_env: tuple[TestClient, SessionStore],
) -> None:
    client, temp_store = isolated_env
    hdr = {"X-Client-ID": "cache_tester"}

    r = client.post(
        "/api/sessions/sample",
        headers=hdr,
        json={"sample_id": "ecommerce_sales", "lang": "en", "page_size": 15},
    )
    assert r.status_code == 200
    sid = r.json()["meta"]["session_id"]

    # Apply pipeline with a rename followed by a step targeting the old column name (triggers MISSING_COLUMN warning)
    steps = [
        {"op": "rename_column", "params": {"column": "city", "new_name": "kota"}, "enabled": True},
        {"op": "change_case", "params": {"column": "city", "case_type": "upper"}, "enabled": True},
    ]
    put = client.put(f"/api/sessions/{sid}/pipeline?page_size=15", headers=hdr, json={"steps": steps})
    assert put.status_code == 200
    diags = put.json()["step_diagnostics"]
    assert len(diags) == 2
    assert diags[0]["status"] == "ok"
    assert diags[1]["status"] == "warning"
    assert diags[1]["warning_code"] == "MISSING_COLUMN"

    misses_after_put = temp_store.pipeline_cache_misses
    hits_after_put = temp_store.pipeline_cache_hits

    # Pagination, page_size change, search, and sort must all hit cache without recomputing pipeline/profile
    for query in [
        "page=2&page_size=15&lang=en",
        "page=1&page_size=25&lang=en",
        "page=1&page_size=15&search=Jakarta&lang=en",
        "page=1&page_size=15&sort_by=order_id&sort_dir=desc&lang=id",
    ]:
        res = client.get(f"/api/sessions/{sid}/workspace?{query}", headers=hdr)
        assert res.status_code == 200

    assert temp_store.pipeline_cache_misses == misses_after_put
    assert temp_store.pipeline_cache_hits == hits_after_put + 4

