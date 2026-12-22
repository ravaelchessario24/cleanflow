from __future__ import annotations

import hashlib
import json
import shutil
import time
import uuid
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pandas as pd

from app.config import MAX_CACHE_ENTRIES, SESSION_TTL_HOURS
from app.engine.ingestion import (
    ALL_SHEETS_CONCAT,
    ALL_SHEETS_TABS,
    combine_excel_sheets,
    inspect_excel_sheets,
    load_dataframe,
    load_excel_all_sheets,
)
from app.engine.pipeline import execute_pipeline_with_diagnostics
from app.engine.profiler import profile_dataframe
from app.engine.recommender import generate_suggestions


BASE_DATA_DIR = Path(__file__).resolve().parent.parent / "data" / "sessions"
_CLEANUP_INTERVAL_SECS = 600.0


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def _utc_now_iso() -> str:
    return _utc_now().isoformat()


def _sanitize_client_id(raw: str | None) -> str:
    cleaned = "".join(ch for ch in (raw or "") if ch.isalnum() or ch in ("-", "_"))[:64]
    return cleaned or "default"


def normalize_pipeline_steps(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    normalized: list[dict[str, Any]] = []
    for s in steps:
        normalized.append(
            {
                "id": s.get("id") or uuid.uuid4().hex[:8],
                "op": str(s["op"]),
                "params": dict(s.get("params") or {}),
                "enabled": bool(s.get("enabled", True)),
            }
        )
    return normalized


def compute_steps_hash(steps: list[dict[str, Any]]) -> str:
    canonical = [
        {
            "op": str(s.get("op", "")),
            "params": s.get("params") or {},
            "enabled": bool(s.get("enabled", True)),
        }
        for s in steps
    ]
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class SessionStore:
    def __init__(
        self,
        base_dir: Path | None = None,
        max_cache_entries: int | None = None,
        ttl_hours: float | None = None,
    ) -> None:
        self.base_dir = base_dir or BASE_DATA_DIR
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.max_cache_entries = max_cache_entries if max_cache_entries is not None else MAX_CACHE_ENTRIES
        self.ttl_hours = ttl_hours if ttl_hours is not None else SESSION_TTL_HOURS
        self._cache: OrderedDict[str, tuple[pd.DataFrame, dict[str, Any]]] = OrderedDict()
        self._workbook_cache: OrderedDict[str, dict[str, tuple[pd.DataFrame, dict[str, Any]]]] = OrderedDict()
        self._pipeline_cache: OrderedDict[tuple[str, str], dict[str, Any]] = OrderedDict()
        self.pipeline_cache_hits: int = 0
        self.pipeline_cache_misses: int = 0
        self._last_cleanup: float = 0.0

    def _session_dir(self, session_id: str) -> Path:
        safe_id = "".join(ch for ch in session_id if ch.isalnum() or ch in ("-", "_"))
        if not safe_id:
            raise ValueError("Invalid session_id")
        return self.base_dir / safe_id

    def _cache_put(self, session_id: str, raw_df: pd.DataFrame, raw_profile: dict[str, Any]) -> None:
        self._cache[session_id] = (raw_df, raw_profile)
        self._cache.move_to_end(session_id)
        while len(self._cache) > self.max_cache_entries:
            evicted_sid, _ = self._cache.popitem(last=False)
            self.invalidate_pipeline_cache(evicted_sid)

    def _workbook_cache_put(
        self, session_id: str, sheet_map: dict[str, tuple[pd.DataFrame, dict[str, Any]]]
    ) -> None:
        self._workbook_cache[session_id] = sheet_map
        self._workbook_cache.move_to_end(session_id)
        while len(self._workbook_cache) > self.max_cache_entries:
            evicted_sid, _ = self._workbook_cache.popitem(last=False)
            self.invalidate_pipeline_cache(evicted_sid)

    def invalidate_pipeline_cache(
        self, session_id: str, keep_hash: str | None = None, sheet_name: str | None = None
    ) -> None:
        prefix = f"{session_id}::{sheet_name}" if sheet_name is not None else None
        keys_to_remove = []
        for key in list(self._pipeline_cache.keys()):
            k_sid, k_hash = key
            if prefix is not None:
                if k_sid == prefix and (keep_hash is None or k_hash != keep_hash):
                    keys_to_remove.append(key)
            else:
                if (k_sid == session_id or k_sid.startswith(f"{session_id}::")) and (
                    keep_hash is None or k_hash != keep_hash
                ):
                    keys_to_remove.append(key)
        for key in keys_to_remove:
            self._pipeline_cache.pop(key, None)

    def _pipeline_cache_put(
        self, cache_scope_id: str, steps_hash: str, entry: dict[str, Any]
    ) -> None:
        cache_key = (cache_scope_id, steps_hash)
        self._pipeline_cache[cache_key] = entry
        self._pipeline_cache.move_to_end(cache_key)
        limit = max(self.max_cache_entries * 4, 24)
        while len(self._pipeline_cache) > limit:
            self._pipeline_cache.popitem(last=False)

    def get_or_compute_pipeline(
        self,
        session_id: str,
        raw_df: pd.DataFrame,
        raw_profile: dict[str, Any],
        steps: list[dict[str, Any]],
        *,
        sheet_name: str | None = None,
        cache_result: bool = True,
    ) -> dict[str, Any]:
        scope_id = f"{session_id}::{sheet_name}" if sheet_name is not None else session_id
        steps_hash = compute_steps_hash(steps)
        cache_key = (scope_id, steps_hash)
        cached = self._pipeline_cache.get(cache_key)
        if cached is not None:
            self._pipeline_cache.move_to_end(cache_key)
            self.pipeline_cache_hits += 1
            return cached

        self.pipeline_cache_misses += 1
        if steps:
            cleaned_df, diagnostics = execute_pipeline_with_diagnostics(raw_df, steps)
            has_enabled = any(s.get("enabled", True) for s in steps)
            current_profile = profile_dataframe(cleaned_df) if has_enabled else raw_profile
        else:
            cleaned_df = raw_df
            diagnostics = []
            current_profile = raw_profile

        suggestions = generate_suggestions(raw_df, raw_profile, current_profile)
        entry = {
            "steps_hash": steps_hash,
            "cleaned_df": cleaned_df,
            "profile": current_profile,
            "suggestions": suggestions,
            "step_diagnostics": diagnostics,
        }
        if cache_result:
            self._pipeline_cache_put(scope_id, steps_hash, entry)
        return entry

    def cleanup_expired_sessions(self, force: bool = False) -> int:
        now_mono = time.monotonic()
        if not force and (now_mono - self._last_cleanup) < _CLEANUP_INTERVAL_SECS:
            return 0
        self._last_cleanup = now_mono

        if not self.base_dir.exists():
            return 0
        cutoff = _utc_now() - timedelta(hours=self.ttl_hours)
        removed = 0
        for child in list(self.base_dir.iterdir()):
            if not child.is_dir():
                continue
            meta_path = child / "meta.json"
            try:
                if meta_path.exists():
                    meta = json.loads(meta_path.read_text(encoding="utf-8"))
                    ts_str = str(meta.get("updated_at") or meta.get("created_at") or "")
                    ts = datetime.fromisoformat(ts_str.replace("Z", "+00:00"))
                    if ts.tzinfo is None:
                        ts = ts.replace(tzinfo=timezone.utc)
                else:
                    ts = datetime.fromtimestamp(child.stat().st_mtime, tz=timezone.utc)
                if ts < cutoff:
                    self._cache.pop(child.name, None)
                    self._workbook_cache.pop(child.name, None)
                    self.invalidate_pipeline_cache(child.name)
                    shutil.rmtree(child, ignore_errors=True)
                    removed += 1
            except Exception:
                continue
        return removed

    def create_session_from_file(
        self,
        source_path: Path,
        original_filename: str,
        file_type: str,
        delimiter: str = "auto",
        sheet_name: str | None = None,
        has_header: bool = True,
        client_id: str = "default",
    ) -> tuple[dict[str, Any], pd.DataFrame, dict[str, Any], list[dict[str, Any]]]:
        self.cleanup_expired_sessions()
        owner_id = _sanitize_client_id(client_id)
        session_id = uuid.uuid4().hex[:12]
        sdir = self._session_dir(session_id)
        sdir.mkdir(parents=True, exist_ok=True)

        ext = file_type.lower().lstrip(".")
        raw_dest = sdir / f"raw_data.{ext}"
        sheet_mode = "single"
        sheet_pipelines: dict[str, list[dict[str, Any]]] | None = None

        try:
            if source_path.resolve() != raw_dest.resolve():
                raw_dest.write_bytes(source_path.read_bytes())

            available_sheets: list[str] = []
            if ext == "xlsx" and sheet_name == ALL_SHEETS_TABS:
                all_sheets = load_excel_all_sheets(raw_dest, has_header=has_header)
                available_sheets = list(all_sheets.keys())
                resolved_delim = ","
                resolved_encoding = "utf-8"
                resolved_sheet = available_sheets[0]
                if len(available_sheets) > 1:
                    sheet_mode = "tabs"
                    sheet_map: dict[str, tuple[pd.DataFrame, dict[str, Any]]] = {}
                    sheet_pipelines = {}
                    for sname, sdf in all_sheets.items():
                        sheet_map[sname] = (sdf, profile_dataframe(sdf))
                        sheet_pipelines[sname] = []
                    self._workbook_cache_put(session_id, sheet_map)
                    raw_df, raw_profile = sheet_map[resolved_sheet]
                else:
                    raw_df = all_sheets[resolved_sheet]
                    raw_profile = profile_dataframe(raw_df)
                    self._cache_put(session_id, raw_df, raw_profile)
            elif ext == "xlsx" and sheet_name == ALL_SHEETS_CONCAT:
                all_sheets = load_excel_all_sheets(raw_dest, has_header=has_header)
                available_sheets = list(all_sheets.keys())
                sheet_mode = "concat"
                resolved_delim = ","
                resolved_encoding = "utf-8"
                resolved_sheet = ALL_SHEETS_CONCAT
                raw_df = combine_excel_sheets(all_sheets)
                raw_profile = profile_dataframe(raw_df)
                self._cache_put(session_id, raw_df, raw_profile)
            else:
                if ext == "xlsx":
                    available_sheets = inspect_excel_sheets(raw_dest)
                raw_df, resolved_delim, resolved_sheet, resolved_encoding = load_dataframe(
                    raw_dest,
                    file_type=ext,
                    delimiter=delimiter,
                    sheet_name=sheet_name,
                    has_header=has_header,
                )
                raw_profile = profile_dataframe(raw_df)
                self._cache_put(session_id, raw_df, raw_profile)
        except Exception:
            shutil.rmtree(sdir, ignore_errors=True)
            raise

        now_iso = _utc_now_iso()

        meta: dict[str, Any] = {
            "session_id": session_id,
            "client_id": owner_id,
            "filename": original_filename,
            "file_type": ext,
            "raw_file": raw_dest.name,
            "delimiter": resolved_delim,
            "encoding": resolved_encoding,
            "sheet_name": resolved_sheet,
            "sheet_mode": sheet_mode,
            "available_sheets": available_sheets,
            "has_header": has_header,
            "row_count": raw_profile["row_count"],
            "col_count": raw_profile["col_count"],
            "quality_score": raw_profile["quality_score"],
            "step_count": 0,
            "created_at": now_iso,
            "updated_at": now_iso,
        }
        (sdir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        (sdir / "pipeline.json").write_text("[]", encoding="utf-8")
        if sheet_pipelines is not None:
            (sdir / "sheet_pipelines.json").write_text(
                json.dumps(sheet_pipelines, indent=2), encoding="utf-8"
            )

        return meta, raw_df, raw_profile, []

    def _read_owned_meta(self, session_id: str, client_id: str) -> tuple[Path, dict[str, Any]]:
        sdir = self._session_dir(session_id)
        meta_path = sdir / "meta.json"
        if not meta_path.exists():
            raise FileNotFoundError(f"Session not found: {session_id}")
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        expected = _sanitize_client_id(client_id)
        owner = _sanitize_client_id(meta.get("client_id"))
        if owner != expected:
            raise FileNotFoundError(f"Session not found: {session_id}")
        meta.setdefault("sheet_mode", "single")
        return sdir, meta

    def _ensure_workbook_loaded(
        self, sdir: Path, meta: dict[str, Any]
    ) -> dict[str, tuple[pd.DataFrame, dict[str, Any]]]:
        sid = meta["session_id"]
        if sid in self._workbook_cache:
            self._workbook_cache.move_to_end(sid)
            return self._workbook_cache[sid]
        raw_path = sdir / meta["raw_file"]
        all_sheets = load_excel_all_sheets(raw_path, has_header=bool(meta.get("has_header", True)))
        sheet_map = {sname: (sdf, profile_dataframe(sdf)) for sname, sdf in all_sheets.items()}
        self._workbook_cache_put(sid, sheet_map)
        return sheet_map

    def _read_sheet_pipelines(
        self, sdir: Path, sheet_names: list[str]
    ) -> dict[str, list[dict[str, Any]]]:
        sp_path = sdir / "sheet_pipelines.json"
        raw: dict[str, list[dict[str, Any]]] = (
            json.loads(sp_path.read_text(encoding="utf-8")) if sp_path.exists() else {}
        )
        return {name: list(raw.get(name, [])) for name in sheet_names}

    def load_session(
        self, session_id: str, client_id: str = "default", sheet_name: str | None = None
    ) -> tuple[dict[str, Any], pd.DataFrame, dict[str, Any], list[dict[str, Any]]]:
        sdir, meta = self._read_owned_meta(session_id, client_id)

        if meta.get("sheet_mode") == "tabs":
            sheet_map = self._ensure_workbook_loaded(sdir, meta)
            names = list(sheet_map.keys())
            active_sheet = (
                sheet_name
                if sheet_name and sheet_name in sheet_map
                else (meta.get("sheet_name") if meta.get("sheet_name") in sheet_map else names[0])
            )
            meta["sheet_name"] = active_sheet
            meta["available_sheets"] = names
            sp = self._read_sheet_pipelines(sdir, names)
            raw_df, raw_profile = sheet_map[active_sheet]
            return meta, raw_df, raw_profile, sp[active_sheet]

        pipeline_path = sdir / "pipeline.json"
        steps = json.loads(pipeline_path.read_text(encoding="utf-8")) if pipeline_path.exists() else []

        if session_id in self._cache:
            self._cache.move_to_end(session_id)
            raw_df, raw_profile = self._cache[session_id]
        else:
            raw_path = sdir / meta["raw_file"]
            raw_df, _, _, resolved_enc = load_dataframe(
                raw_path,
                file_type=meta["file_type"],
                delimiter=meta.get("delimiter", ","),
                sheet_name=meta.get("sheet_name"),
                has_header=bool(meta.get("has_header", True)),
            )
            if not meta.get("encoding"):
                meta["encoding"] = resolved_enc
            raw_profile = profile_dataframe(raw_df)
            self._cache_put(session_id, raw_df, raw_profile)

        return meta, raw_df, raw_profile, steps

    def load_workbook_state(
        self, session_id: str, client_id: str = "default"
    ) -> tuple[
        dict[str, Any],
        dict[str, tuple[pd.DataFrame, dict[str, Any]]],
        dict[str, list[dict[str, Any]]],
    ]:
        sdir, meta = self._read_owned_meta(session_id, client_id)
        sheet_map = self._ensure_workbook_loaded(sdir, meta)
        sp = self._read_sheet_pipelines(sdir, list(sheet_map.keys()))
        return meta, sheet_map, sp

    def save_pipeline(
        self,
        session_id: str,
        steps: list[dict[str, Any]],
        client_id: str = "default",
        sheet_name: str | None = None,
    ) -> list[dict[str, Any]]:
        sdir, meta = self._read_owned_meta(session_id, client_id)
        normalized = normalize_pipeline_steps(steps)
        if meta.get("sheet_mode") == "tabs":
            sheet_map = self._ensure_workbook_loaded(sdir, meta)
            names = list(sheet_map.keys())
            target = (
                sheet_name
                if sheet_name and sheet_name in sheet_map
                else (meta.get("sheet_name") if meta.get("sheet_name") in sheet_map else names[0])
            )
            sp = self._read_sheet_pipelines(sdir, names)
            sp[target] = normalized
            (sdir / "sheet_pipelines.json").write_text(json.dumps(sp, indent=2), encoding="utf-8")
            self.invalidate_pipeline_cache(
                session_id, keep_hash=compute_steps_hash(normalized), sheet_name=target
            )
            return normalized

        (sdir / "pipeline.json").write_text(json.dumps(normalized, indent=2), encoding="utf-8")
        self.invalidate_pipeline_cache(session_id, keep_hash=compute_steps_hash(normalized))
        return normalized

    def update_session_summary(
        self,
        session_id: str,
        current_profile: dict[str, Any],
        steps: list[dict[str, Any]],
        client_id: str = "default",
        active_sheet: str | None = None,
        total_step_count: int | None = None,
    ) -> None:
        sdir, meta = self._read_owned_meta(session_id, client_id)
        if active_sheet and meta.get("sheet_mode") == "tabs":
            meta["sheet_name"] = active_sheet
        meta["row_count"] = int(current_profile["row_count"])
        meta["col_count"] = int(current_profile["col_count"])
        meta["quality_score"] = int(current_profile["quality_score"])
        meta["step_count"] = (
            int(total_step_count)
            if total_step_count is not None
            else sum(1 for s in steps if s.get("enabled", True))
        )
        meta["updated_at"] = _utc_now_iso()
        (sdir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    def list_recent_sessions(self, client_id: str = "default", limit: int = 20) -> list[dict[str, Any]]:
        self.cleanup_expired_sessions()
        if not self.base_dir.exists():
            return []
        expected = _sanitize_client_id(client_id)
        items: list[dict[str, Any]] = []
        for child in self.base_dir.iterdir():
            if not child.is_dir():
                continue
            meta_path = child / "meta.json"
            if not meta_path.exists():
                continue
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                if _sanitize_client_id(meta.get("client_id")) != expected:
                    continue
                items.append(
                    {
                        "session_id": meta["session_id"],
                        "filename": meta["filename"],
                        "file_type": meta.get("file_type", "csv"),
                        "sheet_name": meta.get("sheet_name"),
                        "sheet_mode": meta.get("sheet_mode", "single"),
                        "row_count": int(meta.get("row_count", 0)),
                        "col_count": int(meta.get("col_count", 0)),
                        "quality_score": int(meta.get("quality_score", 0)),
                        "step_count": int(meta.get("step_count", 0)),
                        "updated_at": str(meta.get("updated_at") or meta.get("created_at") or ""),
                    }
                )
            except Exception:
                continue
        items.sort(key=lambda x: x["updated_at"], reverse=True)
        return items[:limit]

    def delete_session(self, session_id: str, client_id: str = "default") -> bool:
        try:
            sdir, _ = self._read_owned_meta(session_id, client_id)
        except FileNotFoundError:
            return False
        self._cache.pop(session_id, None)
        self._workbook_cache.pop(session_id, None)
        self.invalidate_pipeline_cache(session_id)
        shutil.rmtree(sdir, ignore_errors=True)
        return True


store = SessionStore()
