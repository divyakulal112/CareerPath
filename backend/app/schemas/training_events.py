"""Pydantic schemas for CareerMind Admin and Student Training & Event Management."""

from datetime import date, datetime, time
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

EventCategory = Literal[
    "Workshop",
    "Technical Training",
    "Seminar",
    "Webinar",
    "Placement Training",
    "Career Guidance",
    "Other",
]

EventStatus = Literal["Draft", "Published", "Cancelled", "Completed"]

RegistrationStatus = Literal[
    "Pending",
    "Registered",
    "Approved",
    "Rejected",
    "Cancelled",
]

AttendanceStatus = Literal["Present", "Absent"]


def _clean_optional_str(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = str(value).strip()
    return cleaned if cleaned else None


def _clean_course_list(values: Optional[List[str]]) -> List[str]:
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


# ---------------------------------------------------------
# Admin Dashboard & Event Schemas
# ---------------------------------------------------------
class TrainingDashboardSummary(BaseModel):
    total_events: int = 0
    upcoming_events: int = 0
    completed_events: int = 0
    total_registrations: int = 0
    total_present: int = 0
    total_absent: int = 0
    attendance_rate_pct: int = 0


class TrainingDashboardResponse(BaseModel):
    message: str
    data: TrainingDashboardSummary


class TrainingEventCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: Optional[str] = Field(default=None, max_length=4000)
    category: EventCategory = "Workshop"
    speaker: Optional[str] = Field(default=None, max_length=160)
    event_date: date
    start_time: time
    end_time: time
    venue_or_link: Optional[str] = Field(default=None, max_length=400)
    is_online: bool = False
    max_capacity: int = Field(default=100, ge=1, le=10000)
    registration_deadline: Optional[datetime] = None
    requires_approval: bool = False
    target_all_students: bool = True
    target_courses: List[str] = Field(default_factory=list)
    status: EventStatus = "Draft"

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: str) -> str:
        return str(value).strip() if isinstance(value, str) else value

    @field_validator("description", "speaker", "venue_or_link", mode="before")
    @classmethod
    def clean_opt(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("target_courses", mode="before")
    @classmethod
    def clean_courses(cls, value: Optional[List[str]]) -> List[str]:
        return _clean_course_list(value)

    @model_validator(mode="after")
    def validate_times(self):
        if self.end_time <= self.start_time:
            raise ValueError("End time must be after start time.")
        return self


class TrainingEventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = Field(default=None, max_length=4000)
    category: Optional[EventCategory] = None
    speaker: Optional[str] = Field(default=None, max_length=160)
    event_date: Optional[date] = None
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    venue_or_link: Optional[str] = Field(default=None, max_length=400)
    is_online: Optional[bool] = None
    max_capacity: Optional[int] = Field(default=None, ge=1, le=10000)
    registration_deadline: Optional[datetime] = None
    requires_approval: Optional[bool] = None
    target_all_students: Optional[bool] = None
    target_courses: Optional[List[str]] = None
    status: Optional[EventStatus] = None

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return str(value).strip()

    @field_validator("description", "speaker", "venue_or_link", mode="before")
    @classmethod
    def clean_opt(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value)

    @field_validator("target_courses", mode="before")
    @classmethod
    def clean_courses(cls, value: Optional[List[str]]) -> Optional[List[str]]:
        if value is None:
            return None
        return _clean_course_list(value)


class TrainingEventStatusUpdate(BaseModel):
    status: EventStatus


class TrainingEventItem(BaseModel):
    id: str
    title: str
    description: Optional[str] = None
    category: EventCategory = "Workshop"
    speaker: Optional[str] = None
    event_date: str
    start_time: str
    end_time: str
    venue_or_link: Optional[str] = None
    is_online: bool = False
    max_capacity: int = 100
    registration_deadline: Optional[str] = None
    requires_approval: bool = False
    target_all_students: bool = True
    target_courses: List[str] = Field(default_factory=list)
    status: EventStatus = "Draft"
    active_registrations_count: int = 0
    pending_count: int = 0
    present_count: int = 0
    absent_count: int = 0
    attendance_rate_pct: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class TrainingEventListResponse(BaseModel):
    message: str
    data: List[TrainingEventItem] = Field(default_factory=list)


class TrainingEventSingleResponse(BaseModel):
    message: str
    data: TrainingEventItem


# ---------------------------------------------------------
# Registration & Attendance Schemas
# ---------------------------------------------------------
class AdminRegistrationItem(BaseModel):
    id: str
    event_id: str
    profile_id: str
    student_name: str
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    registration_status: RegistrationStatus = "Registered"
    attendance_status: Optional[AttendanceStatus] = None
    attendance_marked_at: Optional[str] = None
    attendance_marked_by: Optional[str] = None
    registered_at: Optional[str] = None
    updated_at: Optional[str] = None


class AdminRegistrationListResponse(BaseModel):
    message: str
    data: List[AdminRegistrationItem] = Field(default_factory=list)


class AdminRegistrationSingleResponse(BaseModel):
    message: str
    data: AdminRegistrationItem


class RegistrationDecisionUpdate(BaseModel):
    registration_status: Literal["Approved", "Rejected"]


class AttendanceMarkUpdate(BaseModel):
    attendance_status: AttendanceStatus


class TrainingEventReportItem(BaseModel):
    event_id: str
    title: str
    category: EventCategory
    event_date: str
    status: EventStatus
    max_capacity: int
    total_registrations: int
    confirmed_count: int
    pending_count: int
    present_count: int
    absent_count: int
    unmarked_count: int
    attendance_pct: int


class TrainingEventReportResponse(BaseModel):
    message: str
    data: List[TrainingEventReportItem] = Field(default_factory=list)


# ---------------------------------------------------------
# Student Portal Training & Event Schemas
# ---------------------------------------------------------
class StudentEventEligibility(BaseModel):
    is_eligible: bool
    reason: Optional[str] = None


class StudentTrainingEventItem(BaseModel):
    id: str
    title: str
    description: Optional[str] = None
    category: EventCategory = "Workshop"
    speaker: Optional[str] = None
    event_date: str
    start_time: str
    end_time: str
    venue_or_link: Optional[str] = None
    is_online: bool = False
    max_capacity: int = 100
    seats_remaining: int = 100
    registration_deadline: Optional[str] = None
    is_deadline_passed: bool = False
    requires_approval: bool = False
    target_all_students: bool = True
    target_courses: List[str] = Field(default_factory=list)
    status: EventStatus = "Published"
    eligibility: StudentEventEligibility
    my_registration_id: Optional[str] = None
    my_registration_status: Optional[RegistrationStatus] = None
    my_attendance_status: Optional[AttendanceStatus] = None
    my_attendance_marked_at: Optional[str] = None
    registered_at: Optional[str] = None


class StudentTrainingEventListResponse(BaseModel):
    message: str
    data: List[StudentTrainingEventItem] = Field(default_factory=list)


class StudentTrainingEventSingleResponse(BaseModel):
    message: str
    data: StudentTrainingEventItem


class StudentRegistrationItem(BaseModel):
    id: str
    event_id: str
    title: str
    category: EventCategory = "Workshop"
    speaker: Optional[str] = None
    event_date: str
    start_time: str
    end_time: str
    venue_or_link: Optional[str] = None
    is_online: bool = False
    event_status: EventStatus = "Published"
    registration_status: RegistrationStatus = "Registered"
    attendance_status: Optional[AttendanceStatus] = None
    attendance_marked_at: Optional[str] = None
    registered_at: Optional[str] = None


class StudentRegistrationListResponse(BaseModel):
    message: str
    data: List[StudentRegistrationItem] = Field(default_factory=list)


class StudentRegistrationSingleResponse(BaseModel):
    message: str
    data: StudentRegistrationItem
