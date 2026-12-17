"""Pydantic schemas for authenticated Student Achievements endpoints."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

AchievementCategory = Literal[
    "Profile",
    "Skills",
    "Roadmap",
    "Resume",
    "Applications",
    "Interviews",
]


class AchievementItem(BaseModel):
    """Single deterministic milestone with live progress and unlock metadata."""

    achievement_key: str
    title: str
    description: str
    category: AchievementCategory
    unlocked: bool = False
    unlocked_at: Optional[str] = None
    current_value: int = 0
    target_value: int = 1
    progress_percent: int = 0
    newly_unlocked: bool = False
    metadata: Optional[Dict[str, Any]] = None


class AchievementSummary(BaseModel):
    """Aggregate milestone statistics for the authenticated student."""

    total_count: int = 0
    unlocked_count: int = 0
    in_progress_count: int = 0
    completion_percent: int = 0
    newly_unlocked_count: int = 0


class AchievementsPayload(BaseModel):
    """Structured achievements view containing summary, unlocked, and in-progress items."""

    summary: AchievementSummary = Field(default_factory=AchievementSummary)
    unlocked: List[AchievementItem] = Field(default_factory=list)
    in_progress: List[AchievementItem] = Field(default_factory=list)
    all_achievements: List[AchievementItem] = Field(default_factory=list)


class AchievementsResponse(BaseModel):
    """Standard CareerMind response envelope for student achievements."""

    message: str
    data: AchievementsPayload
