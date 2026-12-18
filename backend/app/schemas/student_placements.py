"""Pydantic schemas for student-facing Campus Placement Opportunities endpoints."""

from typing import List, Optional

from pydantic import BaseModel, Field

from app.schemas.admin_placements import (
    DriveApplicationStatus,
    DriveStatus,
    EligibilityResult,
    StatusHistoryItem,
)


class StudentPlacementCompanyInfo(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    website: Optional[str] = None
    location: Optional[str] = None
    industry: Optional[str] = None


class StudentPlacementDriveItem(BaseModel):
    id: str
    company: StudentPlacementCompanyInfo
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
    is_deadline_passed: bool = False
    status: DriveStatus = "Open"
    created_at: Optional[str] = None
    eligibility: EligibilityResult
    already_applied: bool = False
    application_id: Optional[str] = None
    application_status: Optional[DriveApplicationStatus] = None
    applied_at: Optional[str] = None


class StudentPlacementDriveListResponse(BaseModel):
    message: str
    data: List[StudentPlacementDriveItem] = Field(default_factory=list)


class StudentPlacementDriveSingleResponse(BaseModel):
    message: str
    data: StudentPlacementDriveItem


class StudentPlacementApplicationItem(BaseModel):
    id: str
    drive_id: str
    job_title: str
    company_name: str
    company_industry: Optional[str] = None
    location: Optional[str] = None
    salary_package: Optional[str] = None
    drive_status: DriveStatus = "Open"
    application_deadline: Optional[str] = None
    status: DriveApplicationStatus = "Applied"
    applied_at: Optional[str] = None
    updated_at: Optional[str] = None
    status_history: List[StatusHistoryItem] = Field(default_factory=list)


class StudentPlacementApplicationListResponse(BaseModel):
    message: str
    data: List[StudentPlacementApplicationItem] = Field(default_factory=list)


class StudentPlacementApplicationSingleResponse(BaseModel):
    message: str
    data: StudentPlacementApplicationItem
