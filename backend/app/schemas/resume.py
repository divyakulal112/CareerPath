"""Pydantic schemas for Resume Builder, Resume Analyzer, and Career Matching."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

ResumeTemplate = Literal["classic", "modern", "graduate", "compact"]
ResumeSourceType = Literal["builder", "upload"]


def _clean_str(value: Optional[str]) -> str:
    if not isinstance(value, str):
        return ""
    return value.strip()


def _clean_list(values: Optional[List[str]]) -> List[str]:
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


class PersonalDetails(BaseModel):
    full_name: str = ""
    headline: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    linkedin: str = ""
    github: str = ""
    portfolio: str = ""

    @field_validator("*", mode="before")
    @classmethod
    def strip_all(cls, value: Optional[str]) -> str:
        return _clean_str(value)


class EducationEntry(BaseModel):
    institution: str = ""
    degree: str = ""
    field_of_study: str = ""
    graduation_year: str = ""
    gpa: str = ""


class ProjectEntry(BaseModel):
    name: str = ""
    tech_stack: str = ""
    link: str = ""
    description: str = ""


class ExperienceEntry(BaseModel):
    role: str = ""
    organization: str = ""
    duration: str = ""
    description: str = ""


class CertificationEntry(BaseModel):
    name: str = ""
    issuer: str = ""
    year: str = ""


class ResumeContent(BaseModel):
    personal: PersonalDetails = Field(default_factory=PersonalDetails)
    summary: str = ""
    education: List[EducationEntry] = Field(default_factory=list)
    skills: List[str] = Field(default_factory=list)
    projects: List[ProjectEntry] = Field(default_factory=list)
    experience: List[ExperienceEntry] = Field(default_factory=list)
    certifications: List[CertificationEntry] = Field(default_factory=list)

    @field_validator("skills", mode="before")
    @classmethod
    def clean_skills(cls, value: Optional[List[str]]) -> List[str]:
        return _clean_list(value)


class ResumeCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    template: ResumeTemplate = "classic"
    content: ResumeContent

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: str) -> str:
        return _clean_str(value)


class ResumeUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=120)
    template: Optional[ResumeTemplate] = None
    content: Optional[ResumeContent] = None

    @field_validator("title", mode="before")
    @classmethod
    def clean_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _clean_str(value)


class ResumeExportRequest(BaseModel):
    title: str = Field(default="CareerMind Resume", max_length=120)
    template: ResumeTemplate = "classic"
    content: ResumeContent


class ResumeData(BaseModel):
    id: str
    profile_id: str
    title: str
    template: str = "classic"
    content: ResumeContent = Field(default_factory=ResumeContent)
    source_type: str = "builder"
    storage_path: Optional[str] = None
    file_name: Optional[str] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ResumeListResponse(BaseModel):
    message: str
    data: List[ResumeData] = Field(default_factory=list)


class ResumeSingleResponse(BaseModel):
    message: str
    data: ResumeData


class ResumeDeleteResponse(BaseModel):
    message: str
    deleted_id: str


class ExtractedContact(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    linkedin: Optional[str] = None
    github: Optional[str] = None
    portfolio: Optional[str] = None


class ExtractedResumeData(BaseModel):
    contact: ExtractedContact = Field(default_factory=ExtractedContact)
    education: List[str] = Field(default_factory=list)
    skills: List[str] = Field(default_factory=list)
    projects: List[str] = Field(default_factory=list)
    experience: List[str] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    word_count: int = 0
    page_count: int = 0
    raw_text_preview: str = ""


class CareerMatchRequest(BaseModel):
    target_role: str = Field(..., min_length=2, max_length=120)
    skills: List[str] = Field(default_factory=list)

    @field_validator("target_role", mode="before")
    @classmethod
    def clean_role(cls, value: str) -> str:
        return _clean_str(value)

    @field_validator("skills", mode="before")
    @classmethod
    def clean_skills_list(cls, value: Optional[List[str]]) -> List[str]:
        return _clean_list(value)


class CareerMatchResult(BaseModel):
    target_role: str
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    additional_skills: List[str] = Field(default_factory=list)
    coverage_percentage: int = 0
    expected_skill_count: int = 0
    recommendations: List[str] = Field(default_factory=list)
    disclaimer: str = (
        "Skill coverage compares your listed skills against common requirements "
        "for this role. It is not a hiring probability."
    )


class GeminiWeakStatement(BaseModel):
    original_text: str = Field(
        default="",
        description="Exact bullet, phrase, or section snippet from the resume that needs improvement.",
    )
    issue: str = Field(
        default="",
        description="Why this statement is weak, vague, or under-evidenced.",
    )
    evidence_needed: str = Field(
        default="",
        description="What truthful evidence, context, or measurable outcome the student should add.",
    )
    suggested_rewrite: str = Field(
        default="",
        description="Truthful improved phrasing without inventing metrics or experience.",
    )


class GeminiProjectAssessment(BaseModel):
    project_name: str = ""
    relevance: str = ""
    feedback: str = ""


class GeminiSkillEvidence(BaseModel):
    technical_skills_demonstrated: List[str] = Field(default_factory=list)
    soft_skills_demonstrated: List[str] = Field(default_factory=list)
    evidence_summary: str = ""


class GeminiRoleSuitability(BaseModel):
    target_role: str = ""
    suitability_summary: str = ""
    key_skill_gaps: List[str] = Field(default_factory=list)
    missing_role_information: List[str] = Field(default_factory=list)
    role_specific_recommendations: List[str] = Field(default_factory=list)


class GeminiResumeCritique(BaseModel):
    overall_summary: str = ""
    ats_readability_feedback: str = ""
    education_and_experience_feedback: str = ""
    skills_analysis: GeminiSkillEvidence = Field(default_factory=GeminiSkillEvidence)
    project_assessments: List[GeminiProjectAssessment] = Field(default_factory=list)
    weak_or_vague_statements: List[GeminiWeakStatement] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    areas_for_improvement: List[str] = Field(default_factory=list)
    role_suitability: GeminiRoleSuitability = Field(default_factory=GeminiRoleSuitability)


class GeminiAnalysisBlock(BaseModel):
    status: Literal["queued", "processing", "succeeded", "failed", "unconfigured"] = "unconfigured"
    provider: str = "gemini"
    model: Optional[str] = None
    duration_ms: Optional[int] = None
    error_code: Optional[str] = None
    http_status: Optional[int] = None
    error_message: Optional[str] = None
    critique: Optional[GeminiResumeCritique] = None


class ResumeAnalysisResult(BaseModel):
    file_name: str
    storage_path: Optional[str] = None
    storage_saved: bool = False
    extracted_data: ExtractedResumeData
    missing_sections: List[str] = Field(default_factory=list)
    unclear_items: List[str] = Field(default_factory=list)
    suggestions: List[str] = Field(default_factory=list)
    career_match: Optional[CareerMatchResult] = None
    ai_feedback_status: str = "unconfigured"
    ai_feedback_note: str = ""
    gemini_analysis: GeminiAnalysisBlock = Field(default_factory=GeminiAnalysisBlock)


class ResumeAnalysisResponse(BaseModel):
    message: str
    data: ResumeAnalysisResult


class SaveAnalysisRequest(BaseModel):
    resume_id: Optional[str] = None
    file_name: str = Field(..., min_length=1, max_length=200)
    storage_path: Optional[str] = None
    extracted_data: ExtractedResumeData
    missing_sections: List[str] = Field(default_factory=list)
    unclear_items: List[str] = Field(default_factory=list)
    suggestions: List[str] = Field(default_factory=list)
    target_role: Optional[str] = None
    career_match: Optional[CareerMatchResult] = None
    ai_feedback_status: str = "unconfigured"
    gemini_analysis: Optional[GeminiAnalysisBlock] = None


class SavedAnalysisData(BaseModel):
    id: str
    profile_id: str
    resume_id: Optional[str] = None
    file_name: str
    storage_path: Optional[str] = None
    extracted_data: ExtractedResumeData = Field(default_factory=ExtractedResumeData)
    missing_sections: List[str] = Field(default_factory=list)
    unclear_items: List[str] = Field(default_factory=list)
    suggestions: List[str] = Field(default_factory=list)
    target_role: Optional[str] = None
    career_match: Optional[CareerMatchResult] = None
    ai_feedback_status: str = "unconfigured"
    gemini_analysis: Optional[GeminiAnalysisBlock] = None
    created_at: Optional[str] = None


class AnalysisListResponse(BaseModel):
    message: str
    data: List[SavedAnalysisData] = Field(default_factory=list)


class AnalysisSingleResponse(BaseModel):
    message: str
    data: SavedAnalysisData


class RoleMatchResponse(BaseModel):
    message: str
    data: CareerMatchResult


ResumeJobStatus = Literal["queued", "processing", "completed", "failed"]


class ResumeAnalysisJobData(BaseModel):
    job_id: str
    status: ResumeJobStatus
    deduplicated: bool = False
    file_name: str
    target_role: Optional[str] = None
    created_at: str
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    gemini_duration_ms: Optional[int] = None
    total_duration_ms: Optional[int] = None
    error_message: Optional[str] = None
    result: Optional[ResumeAnalysisResult] = None


class ResumeAnalysisJobResponse(BaseModel):
    message: str
    data: ResumeAnalysisJobData
