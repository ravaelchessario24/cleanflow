from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import CORS_ORIGINS


app = FastAPI(
    title="CleanFlow Data Profiling & Cleaning API",
    version="2.0.0",
    description="Non-destructive tabular data profiling, deterministic ETL cleaning pipeline, NLP preprocessing, and Pandas code generator.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
