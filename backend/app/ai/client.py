"""AI provider resolution utilities without hard-coded keys or mock outputs."""

from fastapi import status

from app.ai.providers.base import BaseAIProvider
from app.ai.providers.gemini_provider import GeminiAIProvider
from app.core.config import Settings
from app.core.exceptions import AppException


def get_ai_provider(settings: Settings) -> BaseAIProvider:
    """Resolve the configured AI provider or raise a clear error if unconfigured."""
    provider_name = (settings.ai_provider or "").strip().lower()
    if not provider_name or not settings.ai_api_key:
        raise AppException(
            detail="AI provider credentials are not configured in environment variables.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_code="AI_PROVIDER_NOT_CONFIGURED",
        )

    if provider_name == "gemini":
        return GeminiAIProvider(
            api_key=settings.ai_api_key,
            model=settings.ai_model,
        )

    raise AppException(
        detail=f"AI provider '{settings.ai_provider}' adapter is not registered yet.",
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        error_code="AI_PROVIDER_NOT_IMPLEMENTED",
    )
