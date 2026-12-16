"""Pydantic schemas for authenticated Student Profile endpoints."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator


def _clean_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


def _clean_string_list(values: Optional[List[str]]) -> Optional[List[str]]:
    if values is None:
        return None
    cleaned: List[str] = []
    seen = set()
    for item in values:
        if isinstance(item, str):
            trimmed = item.strip()
            if trimmed and trimmed.lower() not in seen:
                seen.add(trimmed.lower())
                cleaned.append(trimmed)
    return cleaned


class StudentProfileCreate(BaseModel):
    """Payload for creating the authenticated student's profile."""

    full_name: Optional[str] = Field(default=None, max_length=120)
    course: str = Field(..., min_length=1, max_length=120)
    specialization: str = Field(..., min_length=1, max_length=120)
    graduation_year: int = Field(..., ge=1980, le=datetime.now().year + 10)
    target_role: str = Field(..., min_length=1, max_length=120)
    interests: List[str] = Field(default_factory=list)
    technical_skills: Optional[List[str]] = Field(default=None)

    @field_validator("full_name", "course", "specialization", "target_role", mode="before")
    @classmethod
    def strip_strings(cls, value: Optional[str]) -> Optional[str]:
        return _clean_text(value)

    @field_validator("interests", "technical_skills", mode="before")
    @classmethod
    def normalize_lists(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return _clean_string_list(value)


class StudentProfileUpdate(BaseModel):
    """Payload for updating the authenticated student's profile."""

    full_name: Optional[str] = Field(default=None, max_length=120)
    course: Optional[str] = Field(default=None, min_length=1, max_length=120)
    specialization: Optional[str] = Field(default=None, min_length=1, max_length=120)
    graduation_year: Optional[int] = Field(
        default=None, ge=1980, le=datetime.now().year + 10
    )
    target_role: Optional[str] = Field(default=None, min_length=1, max_length=120)
    interests: Optional[List[str]] = Field(default=None)
    technical_skills: Optional[List[str]] = Field(default=None)

    @field_validator("full_name", "course", "specialization", "target_role", mode="before")
    @classmethod
    def strip_strings(cls, value: Optional[str]) -> Optional[str]:
        return _clean_text(value)

    @field_validator("interests", "technical_skills", mode="before")
    @classmethod
    def normalize_lists(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        return _clean_string_list(value)


class StudentProfileData(BaseModel):
    """Serialized student profile returned by FastAPI."""

    id: str
    user_id: str
    full_name: str
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    target_role: Optional[str] = None
    interests: List[str] = Field(default_factory=list)
    technical_skills: List[str] = Field(default_factory=list)
    created_at: Optional[str] = None


class StudentProfileResponse(BaseModel):
    """Standard API envelope for student profile responses."""

    message: str
    data: Optional[StudentProfileData] = None


class StudentProfileDeleteResponse(BaseModel):
    """Response model for deleting a student profile."""

    message: str
    deleted_id: str
