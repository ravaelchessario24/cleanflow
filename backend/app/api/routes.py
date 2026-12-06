from __future__ import annotations

import io
import json
import re
import tempfile
import uuid
from pathlib import Path
from typing import Any, Literal

import pandas as pd
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import Response

from app.config import MAX_UPLOAD_BYTES, MAX_UPLOAD_MB
from app.engine.codegen import generate_pandas_script
from app.engine.ingestion import inspect_excel_sheets
from app.engine.profiler import get_paginated_grid
from app.engine.recommender import build_safe_trim_steps
from app.engine.samples import generate_sample_file, list_samples
from app.engine.transformers import prepare_for_parquet
from app.schemas.models import (
    PipelineUpdateRequest,
    RecentSessionItem,
    SampleItem,
    SampleRequest,
    WorkspaceResponse,
)
from app.storage import normalize_pipeline_steps, store


router = APIRouter(prefix="/api", tags=["cleanflow"])


def _build_workspace_payload(
    meta: dict[str, Any],
    raw_df: pd.DataFrame,
    raw_profile: dict[str, Any],
    steps: list[dict[str, Any]],
    page: int = 1,
    page_size: int = 15,
    lang: str = "en",
    search: str | None = None,
    sort_by: str | None = None,
    sort_dir: str | None = None,
) -> dict[str, Any]:
    computed = store.get_or_compute_pipeline(
        meta["session_id"],
        raw_df,
        raw_profile,
        steps,
    )
    cleaned_df = computed["cleaned_df"]
    current_profile = computed["profile"]
    suggestions = computed["suggestions"]
    step_diagnostics = computed["step_diagnostics"]

    grid = get_paginated_grid(
        cleaned_df,
        current_profile,
        page=page,
        page_size=page_size,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )
    script = generate_pandas_script(meta, steps, lang=lang)

    return {
        "meta": {
            "session_id": meta["session_id"],
            "filename": meta["filename"],
            "file_type": meta["file_type"],
            "delimiter": meta.get("delimiter", ","),
            "encoding": meta.get("encoding", "utf-8"),
            "sheet_name": meta.get("sheet_name"),
            "available_sheets": meta.get("available_sheets", []),
            "has_header": bool(meta.get("has_header", True)),
        },
        "raw_profile": raw_profile,
        "profile": current_profile,
        "grid": grid,
        "suggestions": suggestions,
        "steps": steps,
        "step_diagnostics": step_diagnostics,
        "pandas_script": script,
    }


@router.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/samples", response_model=list[SampleItem])
def get_samples() -> list[dict[str, Any]]:
    return list_samples()


@router.get("/sessions", response_model=list[RecentSessionItem])
def get_recent_sessions(
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> list[dict[str, Any]]:
    return store.list_recent_sessions(client_id=x_client_id, limit=20)


@router.delete("/sessions/{session_id}")
def remove_session(
    session_id: str,
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> dict[str, bool]:
    deleted = store.delete_session(session_id, client_id=x_client_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Session not found: {session_id}")
    return {"deleted": True}


@router.post("/inspect-sheets")
async def inspect_sheets(file: UploadFile = File(...)) -> dict[str, list[str]]:
    filename = file.filename or "workbook.xlsx"
    ext = Path(filename).suffix.lower().lstrip(".")
    if ext == "xls":
        raise HTTPException(
            status_code=400,
            detail="Legacy .xls format is not supported. Please convert the workbook to .xlsx or .csv.",
        )
    if ext != "xlsx":
        raise HTTPException(status_code=400, detail="Only .xlsx workbooks support sheet inspection.")

    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File exceeds maximum {MAX_UPLOAD_MB} MB limit.")

    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as tmp:
        tmp.write(content)
        tmp_path = Path(tmp.name)

    try:
        sheets = inspect_excel_sheets(tmp_path)
        return {"sheets": sheets}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read Excel workbook: {exc}") from exc
    finally:
        tmp_path.unlink(missing_ok=True)


@router.post("/sessions/upload", response_model=WorkspaceResponse)
async def upload_dataset(
    file: UploadFile = File(...),
    delimiter: str = Form("auto"),
    sheet_name: str | None = Form(None),
    has_header: bool = Form(True),
    lang: Literal["en", "id"] = Form("en"),
    page_size: int = Form(15),
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> dict[str, Any]:
    filename = file.filename or "dataset.csv"
    ext = Path(filename).suffix.lower().lstrip(".")
    if ext == "xls":
        raise HTTPException(
            status_code=400,
            detail="Legacy .xls format is not supported. Please convert the workbook to .xlsx or .csv.",
        )
    if ext not in ("csv", "xlsx"):
        raise HTTPException(status_code=400, detail="Unsupported format. Upload a .csv or .xlsx file.")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File exceeds maximum {MAX_UPLOAD_MB} MB limit.")

    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as tmp:
        tmp.write(content)
        tmp_path = Path(tmp.name)

    try:
        meta, raw_df, raw_profile, steps = store.create_session_from_file(
            source_path=tmp_path,
            original_filename=filename,
            file_type=ext,
            delimiter=delimiter,
            sheet_name=sheet_name or None,
            has_header=has_header,
            client_id=x_client_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse dataset: {exc}") from exc
    finally:
        tmp_path.unlink(missing_ok=True)

    return _build_workspace_payload(
        meta, raw_df, raw_profile, steps, page=1, page_size=page_size, lang=lang
    )


@router.post("/sessions/sample", response_model=WorkspaceResponse)
def load_sample(
    req: SampleRequest,
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as tmp_dir:
        try:
            sample_path, filename, file_type = generate_sample_file(req.sample_id, Path(tmp_dir))
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc

        meta, raw_df, raw_profile, steps = store.create_session_from_file(
            source_path=sample_path,
            original_filename=filename,
            file_type=file_type,
            delimiter="auto",
            sheet_name=None,
            has_header=True,
            client_id=x_client_id,
        )

    return _build_workspace_payload(
        meta, raw_df, raw_profile, steps, page=1, page_size=req.page_size, lang=req.lang
    )


@router.get("/sessions/{session_id}/workspace", response_model=WorkspaceResponse)
def get_workspace(
    session_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=200),
    lang: Literal["en", "id"] = Query("en"),
    search: str | None = Query(None),
    sort_by: str | None = Query(None),
    sort_dir: Literal["asc", "desc"] | None = Query(None),
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> dict[str, Any]:
    try:
        meta, raw_df, raw_profile, steps = store.load_session(session_id, client_id=x_client_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return _build_workspace_payload(
        meta,
        raw_df,
        raw_profile,
        steps,
        page=page,
        page_size=page_size,
        lang=lang,
        search=search,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )


@router.put("/sessions/{session_id}/pipeline", response_model=WorkspaceResponse)
def update_pipeline(
    session_id: str,
    req: PipelineUpdateRequest,
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=200),
    lang: Literal["en", "id"] = Query("en"),
    search: str | None = Query(None),
    sort_by: str | None = Query(None),
    sort_dir: Literal["asc", "desc"] | None = Query(None),
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> dict[str, Any]:
    try:
        meta, raw_df, raw_profile, _ = store.load_session(session_id, client_id=x_client_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    candidate_steps = normalize_pipeline_steps([s.model_dump() for s in req.steps])
    try:
        payload = _build_workspace_payload(
            meta,
            raw_df,
            raw_profile,
            candidate_steps,
            page=page,
            page_size=page_size,
            lang=lang,
            search=search,
            sort_by=sort_by,
            sort_dir=sort_dir,
        )
    except (ValueError, re.error) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    saved_steps = store.save_pipeline(session_id, candidate_steps, client_id=x_client_id)
    store.update_session_summary(session_id, payload["profile"], saved_steps, client_id=x_client_id)
    payload["steps"] = saved_steps
    return payload


@router.post("/sessions/{session_id}/safe-trim", response_model=WorkspaceResponse)
def apply_safe_trim(
    session_id: str,
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=1, le=200),
    lang: Literal["en", "id"] = Query("en"),
    search: str | None = Query(None),
    sort_by: str | None = Query(None),
    sort_dir: Literal["asc", "desc"] | None = Query(None),
    x_client_id: str = Header(default="default", alias="X-Client-ID"),
) -> dict[str, Any]:
    try:
        meta, raw_df, raw_profile, existing_steps = store.load_session(session_id, client_id=x_client_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    computed_existing = store.get_or_compute_pipeline(
        session_id,
        raw_df,
        raw_profile,
        existing_steps,
    )
    current_profile = computed_existing["profile"]
    new_steps = build_safe_trim_steps(current_profile)

    merged = list(existing_steps)
    for ns in new_steps:
        merged.append(
            {
                "id": uuid.uuid4().hex[:8],
                "op": ns["op"],
                "params": ns["params"],
                "enabled": True,
            }
        )
    candidate_steps = normalize_pipeline_steps(merged)
    try:
        payload = _build_workspace_payload(
            meta,
            raw_df,
            raw_profile,
            candidate_steps,
            page=page,
            page_size=page_size,
            lang=lang,
            search=search,
            sort_by=sort_by,
            sort_dir=sort_dir,
        )
    except (ValueError, re.error) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    saved_steps = store.save_pipeline(session_id, candidate_steps, client_id=x_client_id)
    store.update_session_summary(session_id, payload["profile"], saved_steps, client_id=x_client_id)
    payload["steps"] = saved_steps
    return payload


@router.get("/sessions/{session_id}/export")
def export_cleaned(
    session_id: str,
    format: Literal["csv", "xlsx", "parquet", "py", "json"] = Query("csv"),
    lang: Literal["en", "id"] = Query("en"),
    client_id: str | None = Query(None),
    x_client_id: str | None = Header(default=None, alias="X-Client-ID"),
) -> Response:
    resolved_client = x_client_id or client_id or "default"
    try:
        meta, raw_df, raw_profile, steps = store.load_session(session_id, client_id=resolved_client)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    stem = Path(meta["filename"]).stem
    computed = store.get_or_compute_pipeline(session_id, raw_df, raw_profile, steps)
    cleaned_df = computed["cleaned_df"]

    if format == "csv":
        data = cleaned_df.to_csv(index=False).encode("utf-8-sig")
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{stem}_cleaned.csv"'},
        )

    if format == "xlsx":
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine="openpyxl") as writer:
            cleaned_df.to_excel(writer, sheet_name="cleaned_data", index=False)
        return Response(
            content=buf.getvalue(),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{stem}_cleaned.xlsx"'},
        )

    if format == "parquet":
        buf = io.BytesIO()
        pq_df = prepare_for_parquet(cleaned_df)
        pq_df.to_parquet(buf, engine="pyarrow", index=False)
        return Response(
            content=buf.getvalue(),
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{stem}_cleaned.parquet"'},
        )

    if format == "py":
        script = generate_pandas_script(meta, steps, lang=lang).encode("utf-8")
        return Response(
            content=script,
            media_type="text/x-python; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{stem}_pipeline.py"'},
        )

    recipe = {
        "cleanflow_recipe_version": "2.0",
        "source_filename": meta["filename"],
        "steps": steps,
    }
    data = json.dumps(recipe, indent=2).encode("utf-8")
    return Response(
        content=data,
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{stem}_recipe.json"'},
    )
