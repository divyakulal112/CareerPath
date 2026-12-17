"""AI provider resolution utilities with process-wide client caching and no hard-coded keys."""

from typing import Dict, Tuple

from fastapi import status

from app.ai.providers.base import BaseAIProvider
from app.ai.providers.gemini_provider import GeminiAIProvider
from app.core.config import Settings
from app.core.exceptions import AppException

_PROVIDER_CACHE: Dict[Tuple[str, str, str], BaseAIProvider] = {}


def get_ai_provider(settings: Settings) -> BaseAIProvider:
    """Resolve and reuse the configured AI provider instance or raise a clear error if unconfigured."""
    provider_name = (settings.ai_provider or "").strip().lower()
    api_key = (settings.ai_api_key or "").strip()
    model = (settings.ai_model or "").strip()

    if not provider_name or not api_key:
        raise AppException(
            detail="AI provider credentials are not configured in environment variables.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_code="AI_PROVIDER_NOT_CONFIGURED",
        )

    cache_key = (provider_name, api_key, model)
    cached = _PROVIDER_CACHE.get(cache_key)
    if cached is not None:
        return cached

    if provider_name == "gemini":
        provider = GeminiAIProvider(
            api_key=api_key,
            model=model,
        )
        _PROVIDER_CACHE[cache_key] = provider
        return provider

    raise AppException(
        detail=f"AI provider '{settings.ai_provider}' adapter is not registered yet.",
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        error_code="AI_PROVIDER_NOT_IMPLEMENTED",
    )
