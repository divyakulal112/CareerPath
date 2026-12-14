"""Root and health-check API endpoints."""

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.health import HealthResponse, RootResponse
from app.services.health_service import get_health_status, get_welcome_status

router = APIRouter(tags=["Health"])


@router.get("/", response_model=RootResponse, summary="API Root")
def home(settings: Settings = Depends(get_settings)) -> RootResponse:
    """Return basic service status and version information."""
    return get_welcome_status(settings)


@router.get("/health", response_model=HealthResponse, summary="Health Check")
def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Verify that the FastAPI backend is responsive."""
    return get_health_status(settings)
