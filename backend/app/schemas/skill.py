"""Pydantic schemas for authenticated Student Skills endpoints."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

SkillCategory = Literal["Technical", "Soft Skills", "Tools & Technologies"]
SkillProficiency = Literal["Beginner", "Intermediate", "Advanced"]


def _clean_optional_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


class SkillCreate(BaseModel):
    """Payload for adding a skill to the authenticated student's profile."""

    skill_name: str = Field(..., min_length=2, max_length=120)
    category: SkillCategory
    proficiency: SkillProficiency
    description: Optional[str] = Field(default=None, max_length=240)

    @field_validator("skill_name", mode="before")
    @classmethod
    def clean_skill_name(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        return value.strip()

    @field_validator("description", mode="before")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_text(value)


class SkillUpdate(BaseModel):
    """Payload for updating an existing skill owned by the authenticated student."""

    skill_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    category: Optional[SkillCategory] = None
    proficiency: Optional[SkillProficiency] = None
    description: Optional[str] = Field(default=None, max_length=240)

    @field_validator("skill_name", mode="before")
    @classmethod
    def clean_skill_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None or not isinstance(value, str):
            return value
        return value.strip()

    @field_validator("description", mode="before")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_text(value)


class SkillData(BaseModel):
    """Serialized skill record returned by FastAPI."""

    id: str
    profile_id: str
    skill_name: str
    category: str
    proficiency: str
    description: Optional[str] = None
    created_at: Optional[str] = None


class SkillListResponse(BaseModel):
    """Response envelope for listing skills."""

    message: str
    data: List[SkillData] = Field(default_factory=list)


class SkillSingleResponse(BaseModel):
    """Response envelope for creating or updating a single skill."""

    message: str
    data: SkillData


class SkillDeleteResponse(BaseModel):
    """Response envelope for deleting a skill."""

    message: str
    deleted_id: str
