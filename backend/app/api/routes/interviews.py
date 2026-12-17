"""Authenticated FastAPI routes for Mock Interview sessions and answer evaluation."""

from uuid import UUID

from fastapi import APIRouter, Depends, status
from fastapi.responses import StreamingResponse

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.interviews import (
    InterviewAnswerResponse,
    InterviewAnswerSubmit,
    InterviewSessionCreate,
    InterviewSessionDeleteResponse,
    InterviewSessionDetailResponse,
    InterviewSessionListResponse,
)
from app.services.interview_service import (
    complete_interview_session,
    delete_interview_session,
    get_my_session_detail,
    list_my_sessions,
    start_interview_session,
    stream_interview_session_start,
    submit_interview_answer,
)

router = APIRouter(prefix="/api/interviews/sessions", tags=["Mock Interviews"])


@router.post(
    "",
    response_model=InterviewSessionDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_session(
    payload: InterviewSessionCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> InterviewSessionDetailResponse:
    """Start a new mock interview session with ONE dynamic Gemini opening question."""
    session_detail = start_interview_session(current_user, payload)
    return InterviewSessionDetailResponse(
        message="Mock interview session started",
        data=session_detail,
    )


@router.post("/stream")
def create_session_stream(
    payload: InterviewSessionCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StreamingResponse:
    """Stream the opening Gemini interview question as NDJSON chunks, then emit the saved session."""
    return StreamingResponse(
        stream_interview_session_start(current_user, payload),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/me", response_model=InterviewSessionListResponse)
def get_my_sessions(
    current_user: AuthenticatedUser = Depends(require_student),
) -> InterviewSessionListResponse:
    """List all mock interview sessions for the authenticated student."""
    sessions = list_my_sessions(current_user)
    return InterviewSessionListResponse(
        message="Interview sessions fetched successfully",
        data=sessions,
    )


@router.get("/{session_id}", response_model=InterviewSessionDetailResponse)
def get_session_details(
    session_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> InterviewSessionDetailResponse:
    """Return an owned interview session with ordered questions, answers, and feedback."""
    detail = get_my_session_detail(current_user, str(session_id))
    return InterviewSessionDetailResponse(
        message="Interview session details fetched successfully",
        data=detail,
    )


@router.post("/{session_id}/answers", response_model=InterviewAnswerResponse)
def post_answer(
    session_id: UUID,
    payload: InterviewAnswerSubmit,
    current_user: AuthenticatedUser = Depends(require_student),
) -> InterviewAnswerResponse:
    """Save a student's answer, evaluate with Gemini, and generate the next conversational turn."""
    saved_answer, next_question, ready_to_complete = submit_interview_answer(
        current_user, str(session_id), payload
    )
    return InterviewAnswerResponse(
        message="Answer submitted successfully",
        data=saved_answer,
        next_question=next_question,
        session_ready_to_complete=ready_to_complete,
    )


@router.patch("/{session_id}/complete", response_model=InterviewSessionDetailResponse)
def finish_session(
    session_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> InterviewSessionDetailResponse:
    """Mark an owned mock interview session completed and generate overall summary when available."""
    completed = complete_interview_session(current_user, str(session_id))
    return InterviewSessionDetailResponse(
        message="Interview session completed",
        data=completed,
    )


@router.delete("/{session_id}", response_model=InterviewSessionDeleteResponse)
def remove_session(
    session_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> InterviewSessionDeleteResponse:
    """Delete an owned mock interview session."""
    deleted_id = delete_interview_session(current_user, str(session_id))
    return InterviewSessionDeleteResponse(
        message="Interview session deleted successfully",
        deleted_id=deleted_id,
    )
