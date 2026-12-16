"""Pydantic schemas for authenticated Career Goals and Roadmap Tasks endpoints."""

from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

GoalPriority = Literal["Low", "Medium", "High"]
GoalStatus = Literal["Not Started", "In Progress", "Completed"]
TaskStatus = Literal["Not Started", "In Progress", "Completed"]
TaskCategory = Literal[
    "Learning & Courses",
    "Projects & Portfolio",
    "Networking",
    "Resume & Applications",
    "Interview Prep",
    "Certifications",
]


def _clean_optional_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


class CareerGoalCreate(BaseModel):
    """Payload for creating a career goal for the authenticated student."""

    target_role: str = Field(..., min_length=2, max_length=120)
    industry: str = Field(..., min_length=1, max_length=120)
    description: str = Field(..., min_length=1, max_length=300)
    target_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    priority: GoalPriority = "Medium"
    status: GoalStatus = "Not Started"

    @field_validator("target_role", "industry", "description", "target_date", mode="before")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip()
        return value


class CareerGoalUpdate(BaseModel):
    """Payload for updating a career goal owned by the authenticated student."""

    target_role: Optional[str] = Field(default=None, min_length=2, max_length=120)
    industry: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, min_length=1, max_length=300)
    target_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    priority: Optional[GoalPriority] = None
    status: Optional[GoalStatus] = None

    @field_validator("target_role", "industry", "description", "target_date", mode="before")
    @classmethod
    def strip_optional_text(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_text(value)


class CareerGoalData(BaseModel):
    """Serialized career goal record returned by FastAPI."""

    id: str
    profile_id: str
    target_role: str
    industry: Optional[str] = None
    description: Optional[str] = None
    target_date: Optional[str] = None
    priority: str = "Medium"
    status: str = "Not Started"
    created_at: Optional[str] = None


class CareerGoalListResponse(BaseModel):
    """Response envelope for listing career goals."""

    message: str
    data: List[CareerGoalData] = Field(default_factory=list)


class CareerGoalSingleResponse(BaseModel):
    """Response envelope for creating or updating a career goal."""

    message: str
    data: CareerGoalData


class CareerGoalDeleteResponse(BaseModel):
    """Response envelope for deleting a career goal."""

    message: str
    deleted_id: str


class RoadmapTaskCreate(BaseModel):
    """Payload for creating a roadmap task under an owned career goal."""

    goal_id: UUID
    title: str = Field(..., min_length=2, max_length=180)
    description: Optional[str] = Field(default=None, max_length=300)
    category: TaskCategory
    duration: str = Field(..., min_length=1, max_length=80)
    status: TaskStatus = "Not Started"

    @field_validator("title", "duration", mode="before")
    @classmethod
    def strip_required_task_text(cls, value: str) -> str:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("description", mode="before")
    @classmethod
    def strip_optional_desc(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_text(value)


class RoadmapTaskUpdate(BaseModel):
    """Payload for updating a roadmap task owned by the authenticated student."""

    title: Optional[str] = Field(default=None, min_length=2, max_length=180)
    description: Optional[str] = Field(default=None, max_length=300)
    category: Optional[TaskCategory] = None
    duration: Optional[str] = Field(default=None, min_length=1, max_length=80)
    status: Optional[TaskStatus] = None

    @field_validator("title", "duration", "description", mode="before")
    @classmethod
    def strip_optional_task_text(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_text(value)


class RoadmapTaskData(BaseModel):
    """Serialized roadmap task record returned by FastAPI."""

    id: str
    goal_id: str
    title: str
    description: Optional[str] = None
    category: Optional[str] = None
    duration: Optional[str] = None
    status: str = "Not Started"
    created_at: Optional[str] = None


class RoadmapTaskListResponse(BaseModel):
    """Response envelope for listing roadmap tasks."""

    message: str
    data: List[RoadmapTaskData] = Field(default_factory=list)


class RoadmapTaskSingleResponse(BaseModel):
    """Response envelope for creating or updating a roadmap task."""

    message: str
    data: RoadmapTaskData


class RoadmapTaskDeleteResponse(BaseModel):
    """Response envelope for deleting a roadmap task."""

    message: str
    deleted_id: str
