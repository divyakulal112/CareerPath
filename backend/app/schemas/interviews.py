"""Pydantic schemas for authenticated Mock Interview endpoints."""

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

InterviewType = Literal["Technical", "Behavioral", "HR", "Mixed"]
InterviewDifficulty = Literal["Beginner", "Intermediate", "Advanced"]
SessionStatus = Literal["In Progress", "Completed"]
FeedbackStatus = Literal["pending", "evaluated", "ai_unavailable"]


class InterviewAnswerFeedback(BaseModel):
    """Structured constructive feedback returned by Gemini for a single interview answer."""

    relevance: str = ""
    clarity: str = ""
    completeness: str = ""
    strengths: List[str] = Field(default_factory=list)
    areas_for_improvement: List[str] = Field(default_factory=list)
    actionable_tip: str = ""


class InterviewOverallFeedback(BaseModel):
    """Structured overall summary returned by Gemini when completing a session."""

    summary: str = ""
    key_strengths: List[str] = Field(default_factory=list)
    priority_improvements: List[str] = Field(default_factory=list)
    next_steps: List[str] = Field(default_factory=list)


class InterviewSessionCreate(BaseModel):
    """Payload to start a new mock interview session."""

    target_role: str = Field(..., min_length=2, max_length=120)
    interview_type: InterviewType = "Mixed"
    difficulty: InterviewDifficulty = "Intermediate"
    question_count: int = Field(default=5, ge=3, le=8)

    @field_validator("target_role", mode="before")
    @classmethod
    def clean_role(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        return value.strip()


class InterviewAnswerSubmit(BaseModel):
    """Payload to submit an answer to a specific question in a session."""

    question_order: int = Field(..., ge=1, le=50)
    answer_text: str = Field(..., min_length=5, max_length=4000)

    @field_validator("answer_text", mode="before")
    @classmethod
    def clean_answer(cls, value: str) -> str:
        if not isinstance(value, str):
            return value
        return value.strip()


class InterviewAnswerData(BaseModel):
    """Serialized interview question and student answer record."""

    id: str
    session_id: str
    question_order: int
    question_text: str
    question_category: Optional[str] = None
    answer_text: Optional[str] = None
    feedback_status: FeedbackStatus = "pending"
    feedback: Optional[Dict[str, Any]] = None
    answered_at: Optional[str] = None
    created_at: Optional[str] = None


class InterviewSessionData(BaseModel):
    """Serialized mock interview session summary."""

    id: str
    profile_id: str
    target_role: str
    interview_type: str
    difficulty: str
    status: str = "In Progress"
    total_questions: int = 0
    answered_questions: int = 0
    overall_feedback: Optional[Dict[str, Any]] = None
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class InterviewSessionDetailData(InterviewSessionData):
    """Full interview session including ordered questions, answers, and feedback."""

    answers: List[InterviewAnswerData] = Field(default_factory=list)


class InterviewSessionListResponse(BaseModel):
    """Response envelope for listing interview sessions."""

    message: str
    data: List[InterviewSessionData] = Field(default_factory=list)


class InterviewSessionDetailResponse(BaseModel):
    """Response envelope for a single interview session with its questions/answers."""

    message: str
    data: InterviewSessionDetailData


class InterviewAnswerResponse(BaseModel):
    """Response envelope for submitting and evaluating an interview answer."""

    message: str
    data: InterviewAnswerData


class InterviewSessionDeleteResponse(BaseModel):
    """Response envelope for deleting an interview session."""

    message: str
    deleted_id: str
