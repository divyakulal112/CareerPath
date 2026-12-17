"""Authenticated FastAPI routes for deterministic Student Achievements."""

from fastapi import APIRouter, Depends

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.achievements import AchievementsResponse
from app.services.achievement_service import get_my_achievements

router = APIRouter(prefix="/api/achievements", tags=["Achievements"])


@router.get("/me", response_model=AchievementsResponse)
def list_my_achievements(
    current_user: AuthenticatedUser = Depends(require_student),
) -> AchievementsResponse:
    """Evaluate and return unlocked and in-progress achievements for the authenticated student."""
    payload = get_my_achievements(current_user)
    return AchievementsResponse(
        message="Achievements fetched successfully",
        data=payload,
    )
