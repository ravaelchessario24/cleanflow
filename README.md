# CleanFlow

CleanFlow is a full-stack web application for tabular data profiling, cleaning, and NLP text preprocessing. It uses a non-destructive pipeline model: uploaded files stay untouched while every cleaning step is stored as an ordered recipe that compiles into a standalone Python (`pandas`) script.

![CleanFlow Demo](docs/cleanflow_demo_preview.gif)

Full HD demo video: [docs/cleanflow_demo.mp4](docs/cleanflow_demo.mp4)

## What It Does

- **File Ingestion:** Supports `.csv` (automatic delimiter detection and UTF-8 / `cp1252` / `latin-1` encoding handling) and multi-sheet `.xlsx` workbooks, plus a built-in demo dataset for quick testing.
- **Automatic Profiling:** Detects column types (`INT`, `FLT`, `STR`, `TEXT`, `URL`, `DATE`, `BOOL`, `MIXED`), missing values, skewness, IQR outliers, duplicate rows, whitespace or casing inconsistencies, and free-text NLP columns.
- **Interactive Data Grid:** Adjustable rows per page (`5`, `10`, `15`, `25`, `50`, `100`), server-side search, column sorting, page jump, horizontal scroll controls, anomaly highlighting, and a Column Inspector with distribution charts and hover explanations.
- **Cleaning and Preprocessing Tools:**
  - Row filtering (`=`, `!=`, `>`, `>=`, `<`, `<=`, contains, not contains, empty, non-empty; keep or remove matching rows).
  - Missing value handling (drop rows, median, mean, mode, constant, forward fill, backward fill).
  - Duplicate removal and outlier handling (IQR or Z-Score winsorizing and removal).
  - Excel-style text and column tools: `TRIM` (edge and internal spaces), `LEN` (character length column), `Split Column` (Text to Columns), `Merge Columns` (CONCAT), currency parsing, ISO date formatting, find and replace (plain text or regex), header `snake_case`, rename, type cast, and drop column.
  - NLP text preprocessing: case folding, noise and symbol cleansing, Indonesian and English stopword removal, and minimum token length filtering, with an option to write results into a new column.
- **Reproducible Pipeline and Export:** Toggle, reorder, delete, reset, or import JSON recipes. Export cleaned data to `.csv`, `.xlsx`, or `.parquet`, along with an audit comparison table and executable `.py` script.
- **Privacy and Interface:** Per-browser session isolation via `X-Client-ID`, configurable LRU cache size and session TTL cleanup, Light and Dark themes, Indonesian and English localization, and a built-in quick guide.

## Tech Stack

- **Backend:** Python 3.12+, FastAPI, Pandas, NumPy, OpenPyXL, PyArrow, Pydantic v2, Pytest
- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS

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

Open `http://localhost:3000` in your browser.

## Deployment

### Backend on Render (Docker)

1. Push this repository to GitHub.
2. In Render, create a new Blueprint (reads `render.yaml`) or a Web Service pointing to `backend/` using `backend/Dockerfile`.
3. Configure environment variables based on `backend/.env.example`:
   - `CORS_ORIGINS`: your production frontend domain (for example `https://cleanflow.vercel.app`)
   - `MAX_UPLOAD_MB`: `50`
   - `MAX_CACHE_ENTRIES`: `6`
   - `SESSION_TTL_HOURS`: `24`
4. Verify the health endpoint at `https://<your-render-service>/api/health`.

### Frontend on Vercel

1. Import the same GitHub repository in Vercel and set the Root Directory to `frontend`.
2. Add the environment variable from `frontend/.env.example`:
   - `NEXT_PUBLIC_API_URL=https://<your-render-service>`
3. Deploy the project, then update `CORS_ORIGINS` in Render to match your live Vercel URL.
