<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/cleanflow_banner_dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/cleanflow_banner_light.svg">
  <img alt="CleanFlow - Tabular data cleaning and reproducible Pandas 3.0 code" src="docs/cleanflow_banner_light.svg" width="100%">
</picture>

<br />

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-303e3f?style=flat-square)](https://ravaelchessario24.github.io/cleanflow/)
[![Next.js 15](https://img.shields.io/badge/Frontend-Next.js_15_%2B_React_19-1e2829?style=flat-square)](frontend/)
[![FastAPI + Pandas 3](https://img.shields.io/badge/Backend-FastAPI_%2B_Pandas_3.0-2b5c4a?style=flat-square)](backend/)
[![Tests](https://img.shields.io/badge/Parity_Tests-4--Way_Verified-303e3f?style=flat-square)](shared/golden_cases.json)
[![Excel Security](https://img.shields.io/badge/Excel_IO-0_CVEs-2b5c4a?style=flat-square)](frontend/package.json)

[**Open Live App**](https://ravaelchessario24.github.io/cleanflow/) | [**Architecture**](#hybrid-architecture) | [**21 Operations**](#operation-matrix) | [**Parity & Security**](#parity-and-security-guarantees) | [**Run Locally**](#run-locally)

</div>

---

## Overview

CleanFlow is a hybrid tabular data profiling, cleaning, and NLP preprocessing workbench. Uploaded files remain untouched while every cleaning operation is stored as an ordered, reversible pipeline that compiles into an executable Python (`pandas >= 3.0`) script.

- **Non-destructive workflow:** Edit parameters in place, toggle, reorder, Undo/Redo (`Ctrl+Z` / `Ctrl+Y`), inspect missing-column or no-op warnings, or reset back to raw data at any point.
- **Multi-sheet Excel workbooks:** Open all `.xlsx` sheets as clickable bottom workbook tabs (each with an independent pipeline and multi-sheet `.xlsx`/`.py` export), combine all sheets vertically into one table with a `_sheet_name` source column, or load a single sheet.
- **Zero-install browser mode:** Runs directly on [GitHub Pages](https://ravaelchessario24.github.io/cleanflow/) with local IndexedDB persistence and zero server cold start.
- **Full-stack Python mode:** Connects to FastAPI, Pandas 3, and PyArrow (`backend/`) for server-side execution and Apache Parquet export.

## Interface Preview

| Light Mode (`#EDE9E6` / `#303E3F`) | Night Mode (`#1E2829` / `#202928`) |
| :---: | :---: |
| ![CleanFlow Light Workspace](docs/cleanflow_light_preview.png) | ![CleanFlow Night Workspace](docs/cleanflow_dark_preview.png) |

Animated walkthrough: [docs/cleanflow_demo_preview.gif](docs/cleanflow_demo_preview.gif) | Full HD video: [docs/cleanflow_demo.mp4](docs/cleanflow_demo.mp4)

## Example Transformation

Dirty tabular input is cleaned interactively while CleanFlow generates the exact Python script that reproduces the table:

| Raw Input | Applied Pipeline Steps | Cleaned Output |
| :--- | :--- | :--- |
| `"  Budi Santoso  "` / `12/05/2025` / `Rp 150.000` / `jakarta` | 1. `drop_duplicates`<br>2. `trim_whitespace`<br>3. `standardize_date`<br>4. `parse_currency`<br>5. `change_case (title)` | `Budi Santoso` / `2025-05-12` / `150000` / `Jakarta` |

```python
import pandas as pd

df = pd.read_csv("ecommerce_sales_raw.csv")
df = df.drop_duplicates()
df["customer_name"] = df["customer_name"].astype("string").str.strip().str.replace(r"\s+", " ", regex=True)
df["order_date"] = standardize_date_series(df["order_date"])
df["amount_idr"] = df["amount_idr"].map(parse_numeric_value)
df["city"] = df["city"].astype("string").str.title()
df.to_csv("cleaned_output.csv", index=False)
```

## Hybrid Architecture

```mermaid
flowchart LR
    UI["Next.js 15 + React 19 UI<br/>(Light & Night, ID & EN)"]

    subgraph BrowserMode["In-Browser Mode (GitHub Pages / Static)"]
        TSE["TS Engine + Codegen<br/>frontend/src/lib/local/engine.ts"]
        IDB["IndexedDB + Step-Hash Cache<br/>frontend/src/lib/local/store.ts"]
        XLS["read-excel-file + write-excel-file<br/>(0 CVEs, multi-sheet .xlsx)"]
    end

    subgraph ServerMode["Full-Stack Mode (Local / Docker)"]
        API["FastAPI + Validation Guard<br/>backend/app/api/routes.py"]
        PYE["Pandas 3 + PyArrow Engine + Codegen<br/>backend/app/engine/"]
        STR["SessionStore + LRU Hash Cache<br/>backend/app/storage.py"]
    end

    G["4-Way Golden Test Suite<br/>shared/golden_cases.json"]

    UI --> TSE
    TSE --> IDB
    TSE --> XLS
    UI --> API
    API --> PYE
    API --> STR
    G -. verifies parity .-> TSE
    G -. verifies parity .-> PYE
```

## Operation Matrix

CleanFlow implements **21 deterministic operations** across 6 categories, with verified parity across both execution engines and generated `.py` scripts:

| Category | Operations | Highlights |
| :--- | :--- | :--- |
| **Row Filtering** | `filter_rows` | `=`, `!=`, `>`, `>=`, `<`, `<=`, contains, not contains, empty, non-empty; keep or remove matches |
| **Missing & Duplicates** | `drop_missing_rows`, `impute_missing`, `drop_duplicates` | Median, mean, mode (safe on all-null columns), typed numeric constant, `ffill`, `bfill`, subset dedupe |
| **Outliers** | `handle_outliers` | IQR (1.5x) and Z-Score (3.0 std dev) winsorize or remove; safely skipped when `IQR == 0`, `std == 0`, or valid rows `< 4` |
| **Text, Currency & Dates** | `trim_whitespace`, `change_case`, `parse_currency`, `standardize_date`, `replace_text`, `string_length` | Excel `TRIM` and `LEN`, column-level DMY/MDY detection with ISO `YYYY-MM-DD` preservation, validated regex replace |
| **Schema & Excel Columns** | `snake_case_headers`, `rename_column`, `cast_type`, `split_column`, `merge_columns`, `drop_column` | Deduplicated `snake_case` headers, Excel Text-to-Columns & CONCAT, bilingual truthy/falsy boolean casting (`ya`/`tidak`, `yes`/`no`) |
| **NLP Preprocessing** | `nlp_case_folding`, `nlp_cleansing`, `nlp_remove_stopwords`, `nlp_tokenize` | URL/HTML/punctuation/number cleanup, Indonesian & English stopwords, minimum token length, optional new output column |

## Parity and Security Guarantees

- **4-Way Golden Parity:** A shared suite in [shared/golden_cases.json](shared/golden_cases.json) verifies identical results across (1) Python engine, (2) executed Python codegen `.py`, (3) TypeScript browser engine under `TZ=Asia/Jakarta`, and (4) TypeScript codegen `.py` executed in Python.
- **Timezone-Safe Dates:** Column-level DMY/MDY detection preserves ISO `YYYY-MM-DD` values and unparseable strings without UTC+7 day shifts or `Date.parse` misparses.
- **Regex & Input Hardening:** Regex syntax, max length (200 chars), and static ReDoS patterns (nested quantifiers and overlapping alternations) are rejected before execution. Backend routes execute pipelines before writing to disk so invalid inputs return HTTP `400` without corrupting sessions.
- **Safe Spreadsheet IO:** Legacy `.xls` files are rejected early in both UI and backend. Browser `.xlsx` read/write uses `read-excel-file` and `write-excel-file` (0 Excel CVEs).
- **Caching & Race Safety:** Step-hash caching avoids recomputing pipelines during pagination, search, and sorting. Frontend queries use `AbortController` and monotonic sequence guards.

## Tech Stack

- **Frontend & Browser Engine:** Next.js 15, React 19, TypeScript, Tailwind CSS, `read-excel-file`, `write-excel-file`, IndexedDB
- **Backend (Full-Stack Mode):** Python 3.12+, FastAPI, Pandas 3, NumPy, OpenPyXL, PyArrow, Pydantic v2, Pytest

## Run Locally

### Backend (FastAPI on port 8000)

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

```powershell
# Windows PowerShell 5.1
.\.venv\Scripts\Activate.ps1
```

```bash
# macOS / Linux
source .venv/bin/activate
```

Install dependencies and start the API server:

```bash
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### Frontend (Next.js on port 3000)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. By default on `localhost`, the frontend connects to the FastAPI backend on port `8000`. Set `NEXT_PUBLIC_ENGINE_MODE=local` to run standalone in browser mode without starting FastAPI.

## Testing

```powershell
# Windows PowerShell 5.1
cd frontend; npm.cmd ci; npm.cmd run test:golden
cd ..\backend; .\.venv\Scripts\python.exe -m pytest -v
```

```bash
# macOS / Linux
cd frontend && npm ci && TZ=Asia/Jakarta npm run test:golden
cd ../backend && .venv/bin/python -m pytest -v
```

## Deployment

### GitHub Pages (Automatic Static Deploy)

1. Push to `main`.
2. Open repository **Settings > Pages** and set **Source** to **GitHub Actions**.
3. The workflow in [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) builds `frontend/` with `NEXT_EXPORT=true` and `NEXT_PUBLIC_ENGINE_MODE=local`, then publishes automatically.

### Optional Self-Hosted Backend (Docker)

1. Build and run [backend/Dockerfile](backend/Dockerfile) with environment variables from `backend/.env.example` (`CORS_ORIGINS`, `MAX_UPLOAD_MB`, `MAX_CACHE_ENTRIES`, `SESSION_TTL_HOURS`).
2. Point your frontend deployment to the backend by setting `NEXT_PUBLIC_API_URL=https://<your-backend-host>`.
