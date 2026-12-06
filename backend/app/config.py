from __future__ import annotations

import os


def _parse_origins(raw: str) -> list[str]:
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return origins or ["http://localhost:3000", "http://127.0.0.1:3000"]


CORS_ORIGINS: list[str] = _parse_origins(
    os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
)
MAX_UPLOAD_MB: int = max(1, int(os.getenv("MAX_UPLOAD_MB", "50")))
MAX_UPLOAD_BYTES: int = MAX_UPLOAD_MB * 1024 * 1024
MAX_CACHE_ENTRIES: int = max(1, int(os.getenv("MAX_CACHE_ENTRIES", "6")))
SESSION_TTL_HOURS: float = max(0.5, float(os.getenv("SESSION_TTL_HOURS", "24")))
