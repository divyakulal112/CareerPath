"""Pydantic schemas for Career Explorer opportunities and Youth4work integration."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

Youth4workJobType = Literal[
    "full-time",
    "part-time",
    "internship",
    "work-from-home",
]

MatchStatus = Literal[
    "calculated",
    "insufficient_listing_data",
    "profile_incomplete",
]


class OpportunitySearchParams(BaseModel):
    """Validated query parameters forwarded to the Youth4work search_jobs endpoint."""

    query: Optional[str] = Field(default=None, max_length=100)
    city: Optional[str] = Field(default=None, max_length=100)
    type: Optional[Youth4workJobType] = None
    page: int = Field(default=1, ge=1, le=50)

    @field_validator("query", "city", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = str(value).strip()
        return cleaned if cleaned else None


class OpportunityItem(BaseModel):
    """Normalized opportunity item mapped strictly from Youth4work fields."""

    id: str
    external_id: Optional[str] = None
    title: str
    company: Optional[str] = None
    location: Optional[str] = None
    opportunity_type: Optional[str] = None
    category: Literal["job", "internship"] = "job"
    work_mode: Optional[str] = None
    experience_years: Optional[str] = None
    skills: List[str] = Field(default_factory=list)
    is_government: Optional[bool] = None
    posted_date: Optional[str] = None
    source: str = "Youth4work"
    source_url: Optional[str] = None
    match_score: Optional[int] = None
    matched_skills: List[str] = Field(default_factory=list)
    missing_skills: List[str] = Field(default_factory=list)
    total_required_skills: int = 0
    matched_skill_count: int = 0
    match_status: MatchStatus = "insufficient_listing_data"
    explanation: str = ""


class OpportunityListData(BaseModel):
    """Paginated opportunities payload returned by GET /api/opportunities."""

    items: List[OpportunityItem] = Field(default_factory=list)
    page: int = 1
    page_size: int = 0
    has_more: bool = False
    total_returned: int = 0
    source: str = "Youth4work"
    browse_all_url: Optional[str] = None
    applied_filters: Dict[str, Any] = Field(default_factory=dict)


class OpportunityListResponse(BaseModel):
    """Standard CareerMind response envelope for opportunities."""

    message: str
    data: OpportunityListData
