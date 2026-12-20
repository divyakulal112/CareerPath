"""Application configuration loaded from environment variables."""

from functools import lru_cache
import os
from pathlib import Path
from typing import List

from pydantic import BaseModel, Field, field_validator

BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_ENV_FILE = BACKEND_DIR / ".env"


def load_dotenv_file(env_path: Path = DEFAULT_ENV_FILE) -> None:
    """Load key=value pairs from a local .env file without overriding pre-existing OS env vars."""
    if not env_path.is_file():
        return

    parsed_from_file: dict[str, str] = {}
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            # Later entries in the same .env file override earlier duplicates
            parsed_from_file[key] = value

    for key, value in parsed_from_file.items():
        os.environ.setdefault(key, value)


def _parse_bool(value: str | None, default: bool) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(value: str | None) -> List[str]:
    if not value:
        return ["http://localhost:5173"]
    origins = [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
    return origins or ["http://localhost:5173"]


class Settings(BaseModel):
    """Typed runtime configuration for the CareerMind backend."""

    app_name: str = Field(default="CareerMind API")
    app_description: str = Field(default="Backend for the CareerMind AI Career Agent")
    app_version: str = Field(default="1.0.0")
    environment: str = Field(default="development")
    debug: bool = Field(default=True)

    host: str = Field(default="127.0.0.1")
    port: int = Field(default=8000)

    allowed_origins: List[str] = Field(default_factory=lambda: ["http://localhost:5173"])
    allowed_origin_regex: str | None = Field(default=None)

    ai_provider: str = Field(default="")
    ai_api_key: str = Field(default="", repr=False)
    ai_model: str = Field(default="gemini-3.5-flash-lite")
    ai_fallback_model: str = Field(default="")
    ai_request_timeout_ms: int = Field(default=45000)

    @field_validator("ai_request_timeout_ms")
    @classmethod
    def validate_ai_request_timeout_ms(cls, value: int) -> int:
        if not 5000 <= value <= 180000:
            raise ValueError("AI_REQUEST_TIMEOUT_MS must be between 5000 and 180000.")
        return value

    @field_validator("port")
    @classmethod
    def validate_port(cls, value: int) -> int:
        if not 1 <= value <= 65535:
            raise ValueError("PORT must be between 1 and 65535.")
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings loaded from environment variables."""
    load_dotenv_file()

    port_raw = os.getenv("PORT", "8000")
    try:
        port = int(port_raw)
    except ValueError as exc:
        raise ValueError(f"Invalid PORT environment variable: {port_raw!r}") from exc

    timeout_raw = os.getenv("AI_REQUEST_TIMEOUT_MS", "45000").strip()
    try:
        ai_request_timeout_ms = int(timeout_raw) if timeout_raw else 45000
    except ValueError:
        ai_request_timeout_ms = 45000

    resolved_ai_api_key = (
        os.getenv("GEMINI_API_KEY")
        or os.getenv("AI_API_KEY")
        or os.getenv("GOOGLE_API_KEY")
        or ""
    ).strip().strip('"').strip("'")
    resolved_ai_provider = (
        os.getenv("AI_PROVIDER", "").strip()
        or ("gemini" if resolved_ai_api_key else "")
    )
    resolved_ai_model = (
        (os.getenv("GEMINI_MODEL") or os.getenv("AI_MODEL") or "gemini-3.5-flash-lite")
        .strip()
        .strip('"')
        .strip("'")
        or "gemini-3.5-flash-lite"
    )
    resolved_ai_fallback_model = (
        os.getenv("AI_FALLBACK_MODEL", "").strip().strip('"').strip("'")
    )

    return Settings(
        app_name=os.getenv("APP_NAME", "CareerMind API"),
        app_description=os.getenv(
            "APP_DESCRIPTION", "Backend for the CareerMind AI Career Agent"
        ),
        app_version=os.getenv("APP_VERSION", "1.0.0"),
        environment=os.getenv("ENVIRONMENT", "development"),
        debug=_parse_bool(os.getenv("DEBUG"), default=True),
        host=os.getenv("HOST", "127.0.0.1"),
        port=port,
        allowed_origins=_parse_origins(os.getenv("ALLOWED_ORIGINS")),
        allowed_origin_regex=(os.getenv("ALLOWED_ORIGIN_REGEX") or "").strip() or None,
        ai_provider=resolved_ai_provider,
        ai_api_key=resolved_ai_api_key,
        ai_model=resolved_ai_model,
        ai_fallback_model=resolved_ai_fallback_model,
        ai_request_timeout_ms=ai_request_timeout_ms,
    )
