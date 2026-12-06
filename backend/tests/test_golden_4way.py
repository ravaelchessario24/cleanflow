from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pytest

from app.engine.codegen import generate_pandas_script
from app.engine.pipeline import execute_pipeline


REPO_ROOT = Path(__file__).resolve().parents[2]
GOLDEN_PATH = REPO_ROOT / "shared" / "golden_cases.json"
FRONTEND_DIR = REPO_ROOT / "frontend"


def _load_golden_suite() -> dict[str, Any]:
    return json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))


def _table_to_df(table: dict[str, Any]) -> pd.DataFrame:
    cols = table["columns"]
    rows = table["rows"]
    data = {col: [row[idx] for row in rows] for idx, col in enumerate(cols)}
    return pd.DataFrame(data)


def _normalize_cell(v: Any) -> Any:
    if v is None or pd.isna(v):
        return None
    if isinstance(v, (pd.Timestamp,)):
        return v.strftime("%Y-%m-%d")
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        f = float(v)
        if not math.isfinite(f):
            return None
        rounded = round(f, 6)
        return int(rounded) if rounded.is_integer() else rounded
    return str(v)


def _df_to_normalized_table(df: pd.DataFrame) -> dict[str, Any]:
    cols = [str(c) for c in df.columns]
    rows = [[_normalize_cell(v) for v in row] for row in df.itertuples(index=False, name=None)]
    return {"columns": cols, "rows": rows}


def _normalize_expected_table(tbl: dict[str, Any]) -> dict[str, Any]:
    rows = []
    for row in tbl["rows"]:
        norm_row = []
        for v in row:
            if isinstance(v, bool) or v is None or isinstance(v, str):
                norm_row.append(v)
            elif isinstance(v, (int, float)):
                r = round(float(v), 6)
                norm_row.append(int(r) if r.is_integer() else r)
            else:
                norm_row.append(v)
        rows.append(norm_row)
    return {"columns": list(tbl["columns"]), "rows": rows}


def _assert_numeric_columns(df: pd.DataFrame, numeric_cols: list[str], label: str) -> None:
    for col in numeric_cols:
        assert col in df.columns, f"[{label}] Missing expected numeric column {col!r}"
        s = df[col]
        assert pd.api.types.is_numeric_dtype(s) and not pd.api.types.is_bool_dtype(s), (
            f"[{label}] Column {col!r} expected numeric dtype, got {s.dtype}"
        )


def _exec_generated_script(script: str, csv_in: Path, csv_out: Path, label: str) -> pd.DataFrame:
    runnable = script.replace('"__INPUT_CSV__"', json.dumps(str(csv_in))).replace(
        '"cleaned_output.csv"', json.dumps(str(csv_out))
    )
    ns: dict[str, Any] = {}
    exec(compile(runnable, f"{label}.py", "exec"), ns)
    out_df = ns.get("df")
    assert isinstance(out_df, pd.DataFrame), f"[{label}] Script did not produce DataFrame 'df'"
    return out_df


@pytest.fixture(scope="module")
def ts_golden_payload() -> dict[str, Any]:
    node_bin = shutil.which("node")
    tsc_bin = FRONTEND_DIR / "node_modules" / ".bin" / ("tsc.cmd" if os.name == "nt" else "tsc")
    if not node_bin or not tsc_bin.exists():
        pytest.fail(
            f"Node or frontend TypeScript compiler not found (node={node_bin}, tsc={tsc_bin}). "
            "Run 'npm install' inside frontend/ before running 4-way golden tests."
        )

    env = dict(os.environ)
    env["TZ"] = "Asia/Jakarta"

    compile_proc = subprocess.run(
        [str(tsc_bin), "-p", "tsconfig.golden.json"],
        cwd=str(FRONTEND_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert compile_proc.returncode == 0, (
        f"tsc failed compiling golden runner:\nSTDOUT:\n{compile_proc.stdout}\nSTDERR:\n{compile_proc.stderr}"
    )

    run_proc = subprocess.run(
        [node_bin, ".golden-dist/tests/golden_runner.js", "--json"],
        cwd=str(FRONTEND_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert run_proc.returncode == 0, (
        f"TS golden runner failed:\nSTDOUT:\n{run_proc.stdout}\nSTDERR:\n{run_proc.stderr}"
    )
    return json.loads(run_proc.stdout)


_SUITE = _load_golden_suite()


@pytest.mark.parametrize(
    "case",
    _SUITE["valid_cases"],
    ids=[c["id"] for c in _SUITE["valid_cases"]],
)
def test_golden_4way_valid_case(
    case: dict[str, Any],
    ts_golden_payload: dict[str, Any],
    tmp_path: Path,
) -> None:
    case_id = case["id"]
    steps = case["steps"]
    expected = _normalize_expected_table(case["expected"])
    expected_num_cols = case.get("expected_numeric_columns") or []

    # Prepare raw DataFrame and input CSV for both codegen exec targets
    raw_df = _table_to_df(case["input"])
    csv_in = tmp_path / f"{case_id}_in.csv"
    raw_df.to_csv(csv_in, index=False)

    # (a) Python engine
    py_engine_df = execute_pipeline(raw_df, steps)
    py_engine_norm = _df_to_normalized_table(py_engine_df)
    assert py_engine_norm == expected, f"[{case_id}] (a) Python engine mismatch"
    _assert_numeric_columns(py_engine_df, expected_num_cols, f"{case_id}:py_engine")

    # (b) Python codegen executed via exec()
    py_script = generate_pandas_script(
        {
            "filename": "__INPUT_CSV__",
            "file_type": "csv",
            "delimiter": ",",
            "encoding": "utf-8",
            "has_header": True,
        },
        steps,
        lang="en",
    )
    py_codegen_df = _exec_generated_script(
        py_script, csv_in, tmp_path / f"{case_id}_py_out.csv", f"{case_id}_py_codegen"
    )
    py_codegen_norm = _df_to_normalized_table(py_codegen_df)
    assert py_codegen_norm == expected, f"[{case_id}] (b) Python codegen mismatch"
    _assert_numeric_columns(py_codegen_df, expected_num_cols, f"{case_id}:py_codegen")

    # (c) TypeScript browser engine (executed under TZ=Asia/Jakarta)
    ts_entry = ts_golden_payload["valid_results"][case_id]
    ts_engine_norm = _normalize_expected_table(ts_entry["ts_engine"])
    assert ts_engine_norm == expected, f"[{case_id}] (c) TypeScript engine mismatch"

    # (d) TypeScript codegen executed via exec() in Python
    ts_script = ts_entry["ts_codegen_script"]
    ts_codegen_df = _exec_generated_script(
        ts_script, csv_in, tmp_path / f"{case_id}_ts_out.csv", f"{case_id}_ts_codegen"
    )
    ts_codegen_norm = _df_to_normalized_table(ts_codegen_df)
    assert ts_codegen_norm == expected, f"[{case_id}] (d) TypeScript codegen mismatch"
    _assert_numeric_columns(ts_codegen_df, expected_num_cols, f"{case_id}:ts_codegen")

    # 4-way exact parity check
    assert py_engine_norm == py_codegen_norm == ts_engine_norm == ts_codegen_norm


@pytest.mark.parametrize(
    "case",
    _SUITE["invalid_cases"],
    ids=[c["id"] for c in _SUITE["invalid_cases"]],
)
def test_golden_4way_invalid_case(
    case: dict[str, Any],
    ts_golden_payload: dict[str, Any],
) -> None:
    case_id = case["id"]
    raw_df = _table_to_df(case["input"])
    expected_substr = case["error_contains"].lower()

    with pytest.raises(ValueError) as exc_info:
        execute_pipeline(raw_df, case["steps"])
    assert expected_substr in str(exc_info.value).lower(), (
        f"[{case_id}] Python error {str(exc_info.value)!r} did not contain {expected_substr!r}"
    )

    ts_err = ts_golden_payload["invalid_results"][case_id]["error"]
    assert expected_substr in ts_err.lower(), (
        f"[{case_id}] TS error {ts_err!r} did not contain {expected_substr!r}"
    )


def test_golden_suite_covers_all_21_operations() -> None:
    from app.engine.validation import ALLOWED_OPS

    covered_ops = {
        step["op"]
        for case in _SUITE["valid_cases"]
        for step in case["steps"]
    }
    missing = ALLOWED_OPS - covered_ops
    assert not missing, f"Golden suite is missing operations: {sorted(missing)}"
    assert len(ALLOWED_OPS) == 21
