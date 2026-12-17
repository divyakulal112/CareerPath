"""Pydantic schemas for authenticated read-only Administrator Portal endpoints."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

ReadinessFilter = Literal["all", "complete", "incomplete"]


class AdminOverviewData(BaseModel):
    """College-wide read-only metrics aggregated from shared student tables."""

    total_students: int = 0
    profiles_completed: int = 0
    average_profile_completion_pct: int = 0
    students_with_skills: int = 0
    students_with_resumes: int = 0
    total_career_goals: int = 0
    total_roadmap_tasks: int = 0
    completed_roadmap_tasks: int = 0
    overall_roadmap_progress_pct: int = 0
    total_applications: int = 0
    submitted_applications: int = 0
    interviews_count: int = 0
    offers_count: int = 0
    completed_mock_interviews: int = 0
    total_achievements_unlocked: int = 0


class AdminOverviewResponse(BaseModel):
    """Standard CareerMind response envelope for admin overview."""

    message: str
    data: AdminOverviewData


class AdminStudentSummary(BaseModel):
    """Read-only summary of one student's profile and readiness metrics."""

    profile_id: str
    full_name: str
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    target_role: Optional[str] = None
    profile_completion_pct: int = 0
    skills_count: int = 0
    career_goals_count: int = 0
    roadmap_tasks_total: int = 0
    roadmap_tasks_completed: int = 0
    roadmap_progress_pct: int = 0
    resumes_count: int = 0
    resume_analyses_count: int = 0
    applications_count: int = 0
    interviews_stage_count: int = 0
    offers_count: int = 0
    completed_mock_interviews: int = 0
    achievements_unlocked: int = 0
    created_at: Optional[str] = None


class AdminStudentListData(BaseModel):
    """Paginated student directory payload with available filter facets."""

    items: List[AdminStudentSummary] = Field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    total_pages: int = 0
    available_courses: List[str] = Field(default_factory=list)
    available_graduation_years: List[int] = Field(default_factory=list)


class AdminStudentListResponse(BaseModel):
    """Standard CareerMind response envelope for paginated student directory."""

    message: str
    data: AdminStudentListData


class AdminStudentSkillItem(BaseModel):
    skill_name: str
    category: str = "Technical"
    proficiency: str = "Beginner"


class AdminStudentGoalItem(BaseModel):
    id: str
    target_role: str
    industry: Optional[str] = None
    target_date: Optional[str] = None
    priority: str = "Medium"
    status: str = "Not Started"
    tasks_total: int = 0
    tasks_completed: int = 0
    progress_pct: int = 0


class AdminStudentResumeItem(BaseModel):
    id: str
    record_kind: Literal["resume", "uploaded_pdf"] = "resume"
    title: str
    file_name: Optional[str] = None
    template: Optional[str] = "classic"
    source_type: str = "builder"
    target_role: Optional[str] = None
    has_pdf: bool = False
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class AdminStudentApplicationItem(BaseModel):
    id: str
    title: str
    company: Optional[str] = None
    opportunity_type: Optional[str] = None
    status: str = "Saved"
    applied_date: Optional[str] = None
    deadline_date: Optional[str] = None


class AdminStudentInterviewItem(BaseModel):
    id: str
    target_role: str
    interview_type: str = "Mixed"
    difficulty: str = "Intermediate"
    persona: str = "Technical Lead"
    status: str = "In Progress"
    answered_questions: int = 0
    total_questions: int = 0
    created_at: Optional[str] = None


class AdminStudentAchievementItem(BaseModel):
    achievement_key: str
    category: str
    unlocked_at: Optional[str] = None


class AdminStudentDetailData(BaseModel):
    """Authorized read-only student detail view without private secrets or raw transcripts."""

    summary: AdminStudentSummary
    interests: List[str] = Field(default_factory=list)
    skills: List[AdminStudentSkillItem] = Field(default_factory=list)
    career_goals: List[AdminStudentGoalItem] = Field(default_factory=list)
    resumes: List[AdminStudentResumeItem] = Field(default_factory=list)
    applications: List[AdminStudentApplicationItem] = Field(default_factory=list)
    mock_interviews: List[AdminStudentInterviewItem] = Field(default_factory=list)
    achievements: List[AdminStudentAchievementItem] = Field(default_factory=list)


class AdminStudentDetailResponse(BaseModel):
    """Standard CareerMind response envelope for a single student's admin detail."""

    message: str
    data: AdminStudentDetailData


class AdminPlacementFunnel(BaseModel):
    """Institutional application counts across verified ApplicationStatus values."""

    total_applications: int = 0
    saved: int = 0
    applied: int = 0
    interview: int = 0
    offer: int = 0
    rejected: int = 0
    withdrawn: int = 0
    unique_applicants: int = 0
    students_with_interviews: int = 0
    students_with_offers: int = 0


class AdminPlacementCohortItem(BaseModel):
    """Placement readiness summary grouped by course and graduation year."""

    course: str
    graduation_year: Optional[int] = None
    student_count: int = 0
    avg_profile_completion_pct: int = 0
    students_with_resume: int = 0
    applications_count: int = 0
    interviews_count: int = 0
    offers_count: int = 0


class AdminTopSkillItem(BaseModel):
    skill_name: str
    student_count: int = 0


class AdminPlacementsData(BaseModel):
    """Aggregated placement funnel, cohort breakdown, and top skills."""

    funnel: AdminPlacementFunnel = Field(default_factory=AdminPlacementFunnel)
    cohorts: List[AdminPlacementCohortItem] = Field(default_factory=list)
    top_skills: List[AdminTopSkillItem] = Field(default_factory=list)


class AdminPlacementsResponse(BaseModel):
    """Standard CareerMind response envelope for placement analytics."""

    message: str
    data: AdminPlacementsData
