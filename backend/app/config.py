from __future__ import annotations

import os
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
REPO_ROOT = BACKEND_DIR.parent


def _as_bool(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    def __init__(self) -> None:
        self.artifacts_dir = Path(os.getenv("ARTIFACTS_DIR", str(APP_DIR / "artifacts")))
        self.static_dir = Path(os.getenv("STATIC_DIR", str(REPO_ROOT / "frontend" / "dist")))
        self.serve_static = _as_bool(os.getenv("SERVE_STATIC", "false"))
        raw_origins = os.getenv(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
        )
        self.allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
        self.api_title = "Beacon Credit Risk API"
        self.api_version = "1.0.0"


settings = Settings()
