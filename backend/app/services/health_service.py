"""Business logic for API status and health diagnostics."""

from app.core.config import Settings
from app.schemas.health import HealthResponse, RootResponse


def get_welcome_status(settings: Settings) -> RootResponse:
    """Return the root welcome payload using current runtime settings."""
    return RootResponse(
        message="Welcome to CareerMind API",
        status="running",
        version=settings.app_version,
    )


def get_health_status(settings: Settings) -> HealthResponse:
    """Return the application health-check payload."""
    return HealthResponse(
        status="healthy",
        service=settings.app_name,
        environment=settings.environment,
        version=settings.app_version,
    )
