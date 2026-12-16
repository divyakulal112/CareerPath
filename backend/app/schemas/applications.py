"""Pydantic schemas for authenticated Student Application Tracker endpoints."""

from datetime import date
from typing import List, Literal, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator

ApplicationStatus = Literal[
    "Saved",
    "Applied",
    "Interview",
    "Offer",
    "Rejected",
    "Withdrawn",
]


def _clean_optional_str(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = str(value).strip()
    return cleaned if cleaned else None


def _clean_skills_list(values: Optional[List[str]]) -> List[str]:
    if not values:
        return []
    result: List[str] = []
    seen = set()
    for item in values:
        if isinstance(item, str):
            trimmed = item.strip()
            if trimmed and trimmed.lower() not in seen:
                seen.add(trimmed.lower())
                result.append(trimmed)
    return result


def _validate_http_url(value: Optional[str]) -> Optional[str]:
    cleaned = _clean_optional_str(value)
    if cleaned is None:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        raise ValueError("source_url must be a valid http:// or https:// URL.")
    return cleaned


class ApplicationCreate(BaseModel):
    """Payload for saving an opportunity or manually creating an application."""

    external_opportunity_id: Optional[str] = Field(default=None, max_length=160)
    source: str = Field(default="Manual", min_length=1, max_length=80)
    source_url: Optional[str] = Field(default=None, max_length=500)
    title: str = Field(..., min_length=2, max_length=200)
    company: Optional[str] = Field(default=None, max_length=160)
    location: Optional[str] = Field(default=None, max_length=160)
    opportunity_type: Optional[str] = Field(default=None, max_length=80)
    work_mode: Optional[str] = Field(default=None, max_length=80)
    skills: List[str] = Field(default_factory=list)
    status: ApplicationStatus = "Saved"
    applied_date: Optional[date] = None
    deadline_date: Optional[date] = None
    notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator(
        "external_opportunity_id",
        "company",
        "location",
        "opportunity_type",
        "work_mode",
        "notes",
        mode="before",
    )
    @classmethod
    def strip_optional_strings(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("title", "source", mode="before")
    @classmethod
    def strip_required_strings(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        return value.strip()

    @field_validator("source_url", mode="before")
    @classmethod
    def validate_source_url(cls, value: Optional[str]) -> Optional[str]:
        return _validate_http_url(value)

    @field_validator("skills", mode="before")
    @classmethod
    def normalize_skills(cls, value: Optional[List[str]]) -> List[str]:
        return _clean_skills_list(value)


class ApplicationUpdate(BaseModel):
    """Payload for updating permitted fields of an owned student application."""

    source: Optional[str] = Field(default=None, min_length=1, max_length=80)
    source_url: Optional[str] = Field(default=None, max_length=500)
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    company: Optional[str] = Field(default=None, max_length=160)
    location: Optional[str] = Field(default=None, max_length=160)
    opportunity_type: Optional[str] = Field(default=None, max_length=80)
    work_mode: Optional[str] = Field(default=None, max_length=80)
    skills: Optional[List[str]] = None
    status: Optional[ApplicationStatus] = None
    applied_date: Optional[date] = None
    deadline_date: Optional[date] = None
    notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator(
        "company",
        "location",
        "opportunity_type",
        "work_mode",
        "notes",
        mode="before",
    )
    @classmethod
    def strip_optional_strings(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("title", "source", mode="before")
    @classmethod
    def strip_non_empty_strings(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return str(value).strip()

    @field_validator("source_url", mode="before")
    @classmethod
    def validate_source_url(cls, value: Optional[str]) -> Optional[str]:
        return _validate_http_url(value)

    @field_validator("skills", mode="before")
    @classmethod
    def normalize_skills(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return None
        return _clean_skills_list(value)


class ApplicationData(BaseModel):
    """Serialized student application record returned by FastAPI."""

    id: str
    profile_id: str
    external_opportunity_id: Optional[str] = None
    source: str = "Manual"
    source_url: Optional[str] = None
    title: str
    company: Optional[str] = None
    location: Optional[str] = None
    opportunity_type: Optional[str] = None
    work_mode: Optional[str] = None
    skills: List[str] = Field(default_factory=list)
    status: str = "Saved"
    applied_date: Optional[str] = None
    deadline_date: Optional[str] = None
    notes: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ApplicationListResponse(BaseModel):
    """Standard CareerMind response envelope for listing student applications."""

    message: str
    data: List[ApplicationData] = Field(default_factory=list)


class ApplicationSingleResponse(BaseModel):
    """Standard CareerMind response envelope for a single student application."""

    message: str
    data: ApplicationData


class ApplicationDeleteResponse(BaseModel):
    """Standard CareerMind response envelope for deleting an application."""

    message: str
    deleted_id: str
