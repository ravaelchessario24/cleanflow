# CleanFlow

CleanFlow is a hybrid web application for tabular data profiling, cleaning, and NLP text preprocessing. It uses a non-destructive pipeline model: uploaded files stay untouched while every cleaning step is stored as an ordered recipe that compiles into a standalone Python (`pandas`) script.

Live Demo: https://ravaelchessario24.github.io/cleanflow/

![CleanFlow Demo](docs/cleanflow_demo_preview.gif)

Full HD demo video: [docs/cleanflow_demo.mp4](docs/cleanflow_demo.mp4)

## Hybrid Architecture

CleanFlow supports two execution modes from the same codebase:

- **In-Browser Mode (GitHub Pages / Static Hosting):** Runs profiling, all 21 cleaning and NLP operations, IndexedDB session history, pipeline hash caching, Pandas code generation, and CSV / Excel / Python / JSON exports directly inside the browser with zero server cold start and private local processing.
- **Full-Stack Mode (Local or Self-Hosted Docker):** Connects the Next.js frontend to the FastAPI + Pandas + PyArrow backend (`backend/`) for server-side processing, Pytest-verified pipeline execution, and Apache Parquet export.

## What It Does

- **File Ingestion:** Supports `.csv` (automatic delimiter detection and UTF-8 / `cp1252` encoding handling) and multi-sheet `.xlsx` workbooks (legacy `.xls` files are rejected with a clear message), plus a built-in demo dataset for quick testing.
- **Automatic Profiling:** Detects column types (`INT`, `FLT`, `STR`, `TEXT`, `URL`, `DATE`, `BOOL`, `MIXED`), missing values, skewness, IQR outliers, duplicate rows, whitespace or casing inconsistencies, and free-text NLP columns.
- **Interactive Data Grid:** Adjustable rows per page (`5`, `10`, `15`, `25`, `50`, `100`), search, column sorting, page jump, horizontal scroll controls, anomaly highlighting, and a Column Inspector with distribution charts and hover explanations.
- **Cleaning and Preprocessing Tools:**
  - Row filtering (`=`, `!=`, `>`, `>=`, `<`, `<=`, contains, not contains, empty, non-empty; keep or remove matching rows).
  - Missing value handling (drop rows, median, mean, mode, constant, forward fill, backward fill).
  - Duplicate removal and outlier handling (IQR or Z-Score winsorizing and removal).
  - Excel-style text and column tools: `TRIM` (edge and internal spaces), `LEN` (character length column), `Split Column` (Text to Columns), `Merge Columns` (CONCAT), currency parsing, column-aware ISO date formatting, find and replace (plain text or validated regex), header `snake_case`, rename, type cast, and drop column.
  - NLP text preprocessing: case folding, noise and symbol cleansing, Indonesian and English stopword removal, and minimum token length filtering, with an option to write results into a new column.
- **Reproducible Pipeline and Export:** Edit step parameters in place, toggle, reorder, delete, inspect missing-column or no-op warnings, confirm before reset, or import validated JSON recipes. Export cleaned data to `.csv`, `.xlsx`, or `.parquet` (backend mode), along with an audit comparison table and executable `.py` script.
- **Privacy and Interface:** Per-browser session isolation (`X-Client-ID` in backend mode, IndexedDB in browser mode), Light and Dark themes, Indonesian and English localization, and a built-in quick guide.

## Tech Stack

- **Frontend and In-Browser Engine:** Next.js 15, React 19, TypeScript, Tailwind CSS, `read-excel-file`, `write-excel-file`, IndexedDB
- **Backend (Full-Stack Mode):** Python 3.12+, FastAPI, Pandas, NumPy, OpenPyXL, PyArrow, Pydantic v2, Pytest

## Run Locally

### Backend (FastAPI on port 8000)

```bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

```powershell
# Windows PowerShell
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

Run tests:

```bash
pytest -v
```

### Frontend (Next.js on port 3000)

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` in your browser. By default on `localhost`, the frontend connects to the FastAPI backend on port `8000`. Set `NEXT_PUBLIC_ENGINE_MODE=local` if you want to run the frontend standalone without starting the Python server.

## Deployment

### GitHub Pages (Automatic Static Deploy)

1. Push this repository to GitHub (`main` branch).
2. Open repository **Settings > Pages**.
3. Under **Build and deployment > Source**, select **GitHub Actions**.
4. The workflow in `.github/workflows/deploy-pages.yml` builds `frontend/` in static in-browser mode and publishes it automatically on every push to `main`.

### Optional Self-Hosted Backend (Docker)

If you want to host the full-stack Python backend (including `.parquet` export) on your own server or container platform:

1. Build and run `backend/Dockerfile` with environment variables from `backend/.env.example` (`CORS_ORIGINS`, `MAX_UPLOAD_MB`, `MAX_CACHE_ENTRIES`, `SESSION_TTL_HOURS`).
2. Point your frontend deployment to the backend by setting `NEXT_PUBLIC_API_URL=https://<your-backend-host>`.
