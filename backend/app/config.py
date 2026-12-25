from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from dotenv import load_dotenv

# Load .env from backend/ or parent workspace root if present
_BACKEND_ENV = Path(__file__).resolve().parents[1] / ".env"
_ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
if _BACKEND_ENV.exists():
    load_dotenv(dotenv_path=_BACKEND_ENV, override=True)
elif _ROOT_ENV.exists():
    load_dotenv(dotenv_path=_ROOT_ENV, override=True)
else:
    load_dotenv(override=True)


def _split_csv(val: str) -> list[str]:
    return [item.strip() for item in val.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    """Centralized production configuration loaded from environment variables."""

    app_name: str = os.getenv("APP_NAME", "DashTalk AI Agent")
    app_version: str = "1.0.0"
    gemini_api_key: str = os.getenv("GEMINI_API_KEY", "")
    google_sheet_script_url: str = os.getenv("GOOGLE_SHEET_SCRIPT_URL", "")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-4-hydrogen")
    gemini_fallback_model: str = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite")
    gemini_live_model: str = os.getenv("GEMINI_LIVE_MODEL", "gemini-4-live")
    allowed_origins: list[str] = field(
        default_factory=lambda: _split_csv(
            os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        )
    )
    api_auth_token: str = os.getenv("API_AUTH_TOKEN", "")
    rate_limit_rpm: int = int(os.getenv("RATE_LIMIT_RPM", "60"))
    sheet_cache_ttl_sec: int = int(os.getenv("SHEET_CACHE_TTL_SEC", "300"))
    confirmation_ttl_sec: int = int(os.getenv("CONFIRMATION_TTL_SEC", "600"))
    max_tool_rounds: int = int(os.getenv("MAX_TOOL_ROUNDS", "6"))


settings = Settings()
