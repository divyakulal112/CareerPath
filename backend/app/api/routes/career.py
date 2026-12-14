"""Career overview API routes."""

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.career import CareerOverviewResponse
from app.services.career_service import get_career_overview

router = APIRouter(prefix="/api", tags=["Career"])


@router.get(
    "/career",
    response_model=CareerOverviewResponse,
    summary="Get Career Platform Overview",
)
def get_career_data(
    settings: Settings = Depends(get_settings),
) -> CareerOverviewResponse:
    """Return backend connection message and available platform features."""
    return get_career_overview(settings)
