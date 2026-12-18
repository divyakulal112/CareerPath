"""Pydantic schemas for CareerMind Admin Placement Management endpoints."""

from datetime import datetime
from typing import List, Literal, Optional
from urllib.parse import urlparse
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

DriveStatus = Literal["Open", "Closed", "Cancelled"]
DriveApplicationStatus = Literal[
    "Applied",
    "Shortlisted",
    "Interview",
    "Selected",
    "Rejected",
]


def _clean_optional_str(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = str(value).strip()
    return cleaned if cleaned else None


def _clean_str_list(values: Optional[List[str]]) -> List[str]:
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


def _clean_year_list(values: Optional[List[int]]) -> List[int]:
    if not values:
        return []
    cleaned = sorted({int(v) for v in values if 1980 <= int(v) <= 2040})
    return cleaned


def _validate_http_url(value: Optional[str]) -> Optional[str]:
    cleaned = _clean_optional_str(value)
    if cleaned is None:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Website must be a valid http:// or https:// URL.")
    return cleaned


# ---------------------------------------------------------
# Dashboard Summary
# ---------------------------------------------------------
class PlacementSummaryData(BaseModel):
    total_companies: int = 0
    active_drives: int = 0
    total_drives: int = 0
    total_applicants: int = 0
    selected_students: int = 0


class PlacementSummaryResponse(BaseModel):
    message: str
    data: PlacementSummaryData


# ---------------------------------------------------------
# Companies
# ---------------------------------------------------------
class CompanyCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=2000)
    website: Optional[str] = Field(default=None, max_length=400)
    location: Optional[str] = Field(default=None, max_length=160)
    industry: Optional[str] = Field(default=None, max_length=120)

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value: str) -> str:
        return str(value).strip() if isinstance(value, str) else value

    @field_validator("description", "location", "industry", mode="before")
    @classmethod
    def clean_optional_fields(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("website", mode="before")
    @classmethod
    def validate_website(cls, value: Optional[str]) -> Optional[str]:
        return _validate_http_url(value)


class CompanyUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    description: Optional[str] = Field(default=None, max_length=2000)
    website: Optional[str] = Field(default=None, max_length=400)
    location: Optional[str] = Field(default=None, max_length=160)
    industry: Optional[str] = Field(default=None, max_length=120)

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return str(value).strip()

    @field_validator("description", "location", "industry", mode="before")
    @classmethod
    def clean_optional_fields(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("website", mode="before")
    @classmethod
    def validate_website(cls, value: Optional[str]) -> Optional[str]:
        return _validate_http_url(value)


class CompanyItem(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    website: Optional[str] = None
    location: Optional[str] = None
    industry: Optional[str] = None
    drives_count: int = 0
    active_drives_count: int = 0
    total_applicants: int = 0
    selected_count: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class CompanyListResponse(BaseModel):
    message: str
    data: List[CompanyItem] = Field(default_factory=list)


class CompanySingleResponse(BaseModel):
    message: str
    data: CompanyItem


# ---------------------------------------------------------
# Placement Drives
# ---------------------------------------------------------
class PlacementDriveCreate(BaseModel):
    company_id: UUID
    job_title: str = Field(..., min_length=2, max_length=200)
    job_description: Optional[str] = Field(default=None, max_length=4000)
    location: Optional[str] = Field(default=None, max_length=160)
    salary_package: Optional[str] = Field(default=None, max_length=120)
    eligible_courses: List[str] = Field(default_factory=list)
    eligible_graduation_years: List[int] = Field(default_factory=list)
    min_profile_completion_pct: int = Field(default=0, ge=0, le=100)
    require_resume: bool = False
    required_skills: List[str] = Field(default_factory=list)
    application_deadline: Optional[datetime] = None

    @field_validator("job_title", mode="before")
    @classmethod
    def clean_title(cls, value: str) -> str:
        return str(value).strip() if isinstance(value, str) else value

    @field_validator("job_description", "location", "salary_package", mode="before")
    @classmethod
    def clean_optional_fields(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("eligible_courses", "required_skills", mode="before")
    @classmethod
    def clean_lists(cls, value: Optional[List[str]]) -> List[str]:
        return _clean_str_list(value)

    @field_validator("eligible_graduation_years", mode="before")
    @classmethod
    def clean_years(cls, value: Optional[List[int]]) -> List[int]:
        return _clean_year_list(value)


class PlacementDriveUpdate(BaseModel):
    company_id: Optional[UUID] = None
    job_title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    job_description: Optional[str] = Field(default=None, max_length=4000)
    location: Optional[str] = Field(default=None, max_length=160)
    salary_package: Optional[str] = Field(default=None, max_length=120)
    eligible_courses: Optional[List[str]] = None
    eligible_graduation_years: Optional[List[int]] = None
    min_profile_completion_pct: Optional[int] = Field(default=None, ge=0, le=100)
    require_resume: Optional[bool] = None
    required_skills: Optional[List[str]] = None
    application_deadline: Optional[datetime] = None

    @field_validator("job_title", mode="before")
    @classmethod
    def clean_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return str(value).strip()

    @field_validator("job_description", "location", "salary_package", mode="before")
    @classmethod
    def clean_optional_fields(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("eligible_courses", "required_skills", mode="before")
    @classmethod
    def clean_lists(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return None
        return _clean_str_list(value)

    @field_validator("eligible_graduation_years", mode="before")
    @classmethod
    def clean_years(cls, value: Optional[List[int]]) -> Optional[List[int]]:
        if value is None:
            return None
        return _clean_year_list(value)


class PlacementDriveStatusUpdate(BaseModel):
    status: DriveStatus


class PlacementDriveItem(BaseModel):
    id: str
    company_id: str
    company_name: str
    job_title: str
    job_description: Optional[str] = None
    location: Optional[str] = None
    salary_package: Optional[str] = None
    eligible_courses: List[str] = Field(default_factory=list)
    eligible_graduation_years: List[int] = Field(default_factory=list)
    min_profile_completion_pct: int = 0
    require_resume: bool = False
    required_skills: List[str] = Field(default_factory=list)
    application_deadline: Optional[str] = None
    status: DriveStatus = "Open"
    applicants_count: int = 0
    shortlisted_count: int = 0
    interview_count: int = 0
    selected_count: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class PlacementDriveListResponse(BaseModel):
    message: str
    data: List[PlacementDriveItem] = Field(default_factory=list)


class PlacementDriveSingleResponse(BaseModel):
    message: str
    data: PlacementDriveItem


# ---------------------------------------------------------
# Eligibility & Drive Applications
# ---------------------------------------------------------
class EligibilityResult(BaseModel):
    is_eligible: bool
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    unmet_criteria: List[str] = Field(default_factory=list)


class StatusHistoryItem(BaseModel):
    id: str
    from_status: Optional[str] = None
    to_status: DriveApplicationStatus
    changed_by: Optional[str] = None
    note: Optional[str] = None
    changed_at: Optional[str] = None


class DriveApplicationCreate(BaseModel):
    profile_id: UUID
    notes: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("notes", mode="before")
    @classmethod
    def clean_notes(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)


class DriveApplicationStatusUpdate(BaseModel):
    status: DriveApplicationStatus
    note: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("note", mode="before")
    @classmethod
    def clean_note(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)


class DriveApplicationItem(BaseModel):
    id: str
    drive_id: str
    profile_id: str
    student_name: str
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    profile_completion_pct: int = 0
    has_resume: bool = False
    status: DriveApplicationStatus = "Applied"
    notes: Optional[str] = None
    applied_at: Optional[str] = None
    updated_at: Optional[str] = None
    eligibility: EligibilityResult
    status_history: List[StatusHistoryItem] = Field(default_factory=list)


class DriveApplicationListResponse(BaseModel):
    message: str
    data: List[DriveApplicationItem] = Field(default_factory=list)


class DriveApplicationSingleResponse(BaseModel):
    message: str
    data: DriveApplicationItem


class DriveEligibilityStudentItem(BaseModel):
    profile_id: str
    student_name: str
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    profile_completion_pct: int = 0
    has_resume: bool = False
    skills_count: int = 0
    already_applied: bool = False
    application_status: Optional[str] = None
    eligibility: EligibilityResult


class DriveEligibilityListResponse(BaseModel):
    message: str
    data: List[DriveEligibilityStudentItem] = Field(default_factory=list)
