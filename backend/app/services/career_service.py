"""Business logic for CareerMind career overview data."""

from app.core.config import Settings
from app.schemas.career import CareerOverviewResponse


def get_career_overview(settings: Settings) -> CareerOverviewResponse:
    """Return backend status message and available platform features."""
    return CareerOverviewResponse(
        message=f"{settings.app_name} is connected ({settings.environment} mode).",
        features=[
            "Student Profile Management",
            "Skills Inventory & Proficiency Tracking",
            "Career Goals & Milestone Roadmap",
        ],
    )
