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
