"""Business logic for authenticated Mock Interview sessions and answer evaluation."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status

from app.ai.client import get_ai_provider
from app.ai.providers.gemini_provider import GeminiAIProvider
from app.core.auth import AuthenticatedUser
from app.core.config import get_settings
from app.database import supabase
from app.schemas.interviews import (
    FeedbackStatus,
    InterviewAnswerData,
    InterviewAnswerSubmit,
    InterviewDifficulty,
    InterviewSessionCreate,
    InterviewSessionData,
    InterviewSessionDetailData,
    InterviewType,
)


def _handle_db_error(exc: Exception, action: str) -> None:
    if isinstance(exc, HTTPException):
        raise exc
    message = str(exc)
    if (
        "PGRST205" in message
        or "Could not find the table" in message
        or ("relation" in message and "does not exist" in message)
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Mock Interview tables (public.interview_sessions, public.interview_answers) "
                "are not set up yet. Please run backend/sql/interview_tables.sql in the Supabase SQL Editor."
            ),
        ) from exc
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Failed to {action}.",
    ) from exc


def _get_student_profile_id(current_user: AuthenticatedUser) -> Optional[str]:
    resp = (
        supabase.table("student_profiles")
        .select("id")
        .eq("user_id", current_user.id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not resp.data:
        return None
    return str(resp.data[0]["id"])


def _get_owned_session_row(
    current_user: AuthenticatedUser, session_id: str
) -> Dict[str, Any]:
    """Verify session exists and belongs to the authenticated student; return 404 otherwise."""
    owned_profile_id = _get_student_profile_id(current_user)
    if not owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Interview session not found.",
        )

    resp = (
        supabase.table("interview_sessions")
        .select("*")
        .eq("id", session_id)
        .eq("profile_id", owned_profile_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Interview session not found.",
        )
    return resp.data[0]


def _to_answer_data(row: Dict[str, Any]) -> InterviewAnswerData:
    raw_status = row.get("feedback_status") or "pending"
    fb_status: FeedbackStatus = (
        raw_status
        if raw_status in {"pending", "evaluated", "ai_unavailable"}
        else "pending"
    )
    return InterviewAnswerData(
        id=str(row["id"]),
        session_id=str(row["session_id"]),
        question_order=int(row["question_order"]),
        question_text=row.get("question_text") or "",
        question_category=row.get("question_category"),
        answer_text=row.get("answer_text"),
        feedback_status=fb_status,
        feedback=row.get("feedback"),
        answered_at=row.get("answered_at"),
        created_at=row.get("created_at"),
    )


def _to_session_data(row: Dict[str, Any]) -> InterviewSessionData:
    return InterviewSessionData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        target_role=row.get("target_role") or "",
        interview_type=row.get("interview_type") or "Mixed",
        difficulty=row.get("difficulty") or "Intermediate",
        status=row.get("status") or "In Progress",
        total_questions=int(row.get("total_questions") or 0),
        answered_questions=int(row.get("answered_questions") or 0),
        overall_feedback=row.get("overall_feedback"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _build_interview_questions(
    target_role: str,
    interview_type: InterviewType,
    difficulty: InterviewDifficulty,
    count: int,
) -> List[Tuple[str, str]]:
    """Build a structured, role-relevant set of (category, question_text) pairs."""
    role = target_role.strip()
    level_hint = (
        "focusing on core fundamentals"
        if difficulty == "Beginner"
        else "including trade-offs, edge cases, and system reasoning"
        if difficulty == "Advanced"
        else "with concrete examples from your projects or coursework"
    )

    technical_bank: List[Tuple[str, str]] = [
        (
            "Technical",
            f"Walk through a technical project you built that is most relevant to a {role} position, {level_hint}.",
        ),
        (
            "Technical",
            f"How do you debug a stubborn bug or unexpected performance bottleneck when working on {role} tasks?",
        ),
        (
            "Technical",
            f"Explain a core design decision or architecture choice you made for a {role}-related project and what alternatives you considered.",
        ),
        (
            "Technical",
            f"How do you test, validate, and maintain code or deliverable quality in a {role} workflow?",
        ),
        (
            "Technical",
            f"Which tools, frameworks, or concepts are most critical for a {role}, and how have you applied them hands-on?",
        ),
    ]

    behavioral_bank: List[Tuple[str, str]] = [
        (
            "Behavioral",
            "Tell me about a time you faced an ambiguous requirement or tight deadline. How did you prioritize and deliver?",
        ),
        (
            "Behavioral",
            "Describe a situation where you disagreed with a teammate on an approach. How did you resolve it constructively?",
        ),
        (
            "Behavioral",
            "Share an example of a mistake or setback in a project and what you changed afterward.",
        ),
        (
            "Behavioral",
            "Describe a time you had to learn a new technology or concept quickly to finish a project.",
        ),
    ]

    hr_bank: List[Tuple[str, str]] = [
        (
            "HR",
            f"Why are you interested in pursuing a {role} career, and what draws you to this field right now?",
        ),
        (
            "HR",
            f"What are your top strengths for a {role} position, and what skill are you actively working to improve?",
        ),
        (
            "HR",
            "Where do you hope to grow over your first 6 to 12 months in an early-career role?",
        ),
        (
            "HR",
            "What kind of team environment and feedback style helps you do your best work?",
        ),
    ]

    if interview_type == "Technical":
        pool = technical_bank
    elif interview_type == "Behavioral":
        pool = behavioral_bank + hr_bank[:2]
    elif interview_type == "HR":
        pool = hr_bank + behavioral_bank[:2]
    else:
        pool = [
            hr_bank[0],
            technical_bank[0],
            technical_bank[1],
            behavioral_bank[0],
            technical_bank[2],
            behavioral_bank[1],
            hr_bank[1],
            technical_bank[3],
        ]

    return pool[:count]


def _get_gemini_provider() -> Optional[GeminiAIProvider]:
    try:
        provider = get_ai_provider(get_settings())
        if isinstance(provider, GeminiAIProvider) and provider.is_configured():
            return provider
    except Exception:
        return None
    return None


def start_interview_session(
    current_user: AuthenticatedUser, payload: InterviewSessionCreate
) -> InterviewSessionDetailData:
    """Create a new mock interview session and pre-populate ordered questions."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please complete and save your Student Profile before starting a mock interview.",
            )

        questions = _build_interview_questions(
            target_role=payload.target_role,
            interview_type=payload.interview_type,
            difficulty=payload.difficulty,
            count=payload.question_count,
        )

        now_iso = datetime.now(timezone.utc).isoformat()
        session_insert = {
            "profile_id": owned_profile_id,
            "target_role": payload.target_role,
            "interview_type": payload.interview_type,
            "difficulty": payload.difficulty,
            "status": "In Progress",
            "total_questions": len(questions),
            "answered_questions": 0,
            "overall_feedback": None,
            "updated_at": now_iso,
        }
        sess_resp = (
            supabase.table("interview_sessions").insert(session_insert).execute()
        )
        if not sess_resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Interview session could not be created.",
            )

        session_row = sess_resp.data[0]
        session_id = str(session_row["id"])

        answer_rows_to_insert = [
            {
                "session_id": session_id,
                "question_order": idx,
                "question_text": q_text,
                "question_category": q_cat,
                "answer_text": None,
                "feedback_status": "pending",
                "feedback": None,
                "answered_at": None,
            }
            for idx, (q_cat, q_text) in enumerate(questions, start=1)
        ]

        ans_resp = (
            supabase.table("interview_answers")
            .insert(answer_rows_to_insert)
            .execute()
        )
        answers = [_to_answer_data(r) for r in (ans_resp.data or [])]
        answers.sort(key=lambda a: a.question_order)

        session_data = _to_session_data(session_row)
        return InterviewSessionDetailData(**session_data.model_dump(), answers=answers)
    except Exception as exc:
        _handle_db_error(exc, "start interview session")
        raise


def list_my_sessions(current_user: AuthenticatedUser) -> List[InterviewSessionData]:
    """Return all mock interview sessions owned by the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return []

        resp = (
            supabase.table("interview_sessions")
            .select("*")
            .eq("profile_id", owned_profile_id)
            .order("created_at", desc=True)
            .execute()
        )
        return [_to_session_data(row) for row in (resp.data or [])]
    except Exception as exc:
        _handle_db_error(exc, "load interview sessions")
        return []


def get_my_session_detail(
    current_user: AuthenticatedUser, session_id: str
) -> InterviewSessionDetailData:
    """Return owned interview session with ordered questions, answers, and feedback."""
    try:
        session_row = _get_owned_session_row(current_user, session_id)
        ans_resp = (
            supabase.table("interview_answers")
            .select("*")
            .eq("session_id", session_id)
            .order("question_order", desc=False)
            .execute()
        )
        answers = [_to_answer_data(row) for row in (ans_resp.data or [])]
        answers.sort(key=lambda a: a.question_order)
        session_data = _to_session_data(session_row)
        return InterviewSessionDetailData(**session_data.model_dump(), answers=answers)
    except Exception as exc:
        _handle_db_error(exc, "load interview session details")
        raise


def submit_interview_answer(
    current_user: AuthenticatedUser,
    session_id: str,
    payload: InterviewAnswerSubmit,
) -> InterviewAnswerData:
    """Save a student's answer for a question and evaluate it via the existing Gemini provider."""
    try:
        session_row = _get_owned_session_row(current_user, session_id)
        if session_row.get("status") == "Completed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot submit answers to a completed interview session.",
            )

        ans_resp = (
            supabase.table("interview_answers")
            .select("*")
            .eq("session_id", session_id)
            .eq("question_order", payload.question_order)
            .limit(1)
            .execute()
        )
        if not ans_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Interview question not found in this session.",
            )

        answer_row = ans_resp.data[0]
        if answer_row.get("answer_text"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An answer has already been submitted for this question.",
            )

        # Evaluate with existing Gemini provider if configured; never fabricate feedback
        provider = _get_gemini_provider()
        if provider is not None:
            fb_status, critique, err_msg = provider.evaluate_interview_answer(
                target_role=session_row.get("target_role") or "",
                interview_type=session_row.get("interview_type") or "Mixed",
                difficulty=session_row.get("difficulty") or "Intermediate",
                question_text=answer_row.get("question_text") or "",
                answer_text=payload.answer_text,
            )
            if fb_status == "evaluated" and critique is not None:
                feedback_json: Optional[Dict[str, Any]] = critique.model_dump()
            else:
                fb_status = "ai_unavailable"
                feedback_json = {
                    "status": "ai_unavailable",
                    "message": err_msg
                    or "AI feedback is temporarily unavailable. Your answer was saved.",
                }
        else:
            fb_status = "ai_unavailable"
            feedback_json = {
                "status": "ai_unavailable",
                "message": "AI provider is not configured. Your answer was saved without AI feedback.",
            }

        now_iso = datetime.now(timezone.utc).isoformat()
        update_resp = (
            supabase.table("interview_answers")
            .update(
                {
                    "answer_text": payload.answer_text,
                    "feedback_status": fb_status,
                    "feedback": feedback_json,
                    "answered_at": now_iso,
                }
            )
            .eq("id", str(answer_row["id"]))
            .eq("session_id", session_id)
            .execute()
        )
        if not update_resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Answer could not be saved.",
            )

        # Recount answered questions accurately
        all_answers_resp = (
            supabase.table("interview_answers")
            .select("answer_text")
            .eq("session_id", session_id)
            .execute()
        )
        answered_count = sum(
            1
            for row in (all_answers_resp.data or [])
            if isinstance(row.get("answer_text"), str) and row["answer_text"].strip()
        )

        supabase.table("interview_sessions").update(
            {
                "answered_questions": answered_count,
                "updated_at": now_iso,
            }
        ).eq("id", session_id).execute()

        return _to_answer_data(update_resp.data[0])
    except Exception as exc:
        _handle_db_error(exc, "submit interview answer")
        raise


def complete_interview_session(
    current_user: AuthenticatedUser, session_id: str
) -> InterviewSessionDetailData:
    """Mark an owned session completed and save overall AI feedback when available."""
    try:
        session_row = _get_owned_session_row(current_user, session_id)
        if session_row.get("status") == "Completed":
            return get_my_session_detail(current_user, session_id)

        ans_resp = (
            supabase.table("interview_answers")
            .select("*")
            .eq("session_id", session_id)
            .order("question_order", desc=False)
            .execute()
        )
        answer_rows = ans_resp.data or []
        qa_pairs = [
            (str(r.get("question_text") or ""), str(r.get("answer_text") or ""))
            for r in answer_rows
            if isinstance(r.get("answer_text"), str) and r["answer_text"].strip()
        ]

        overall_feedback_json: Optional[Dict[str, Any]] = None
        provider = _get_gemini_provider()
        if provider is not None and qa_pairs:
            overall, _err = provider.summarize_interview_session(
                target_role=session_row.get("target_role") or "",
                interview_type=session_row.get("interview_type") or "Mixed",
                difficulty=session_row.get("difficulty") or "Intermediate",
                qa_pairs=qa_pairs,
            )
            if overall is not None:
                overall_feedback_json = overall.model_dump()

        now_iso = datetime.now(timezone.utc).isoformat()
        upd_resp = (
            supabase.table("interview_sessions")
            .update(
                {
                    "status": "Completed",
                    "answered_questions": len(qa_pairs),
                    "overall_feedback": overall_feedback_json,
                    "updated_at": now_iso,
                }
            )
            .eq("id", session_id)
            .execute()
        )
        updated_session = upd_resp.data[0] if upd_resp.data else {
            **session_row,
            "status": "Completed",
            "answered_questions": len(qa_pairs),
            "overall_feedback": overall_feedback_json,
            "updated_at": now_iso,
        }

        answers = [_to_answer_data(r) for r in answer_rows]
        answers.sort(key=lambda a: a.question_order)
        session_data = _to_session_data(updated_session)
        return InterviewSessionDetailData(**session_data.model_dump(), answers=answers)
    except Exception as exc:
        _handle_db_error(exc, "complete interview session")
        raise


def delete_interview_session(
    current_user: AuthenticatedUser, session_id: str
) -> str:
    """Delete an interview session owned by the authenticated student."""
    try:
        owned_row = _get_owned_session_row(current_user, session_id)
        owned_profile_id = str(owned_row["profile_id"])
        supabase.table("interview_sessions").delete().eq("id", session_id).eq(
            "profile_id", owned_profile_id
        ).execute()
        return session_id
    except Exception as exc:
        _handle_db_error(exc, "delete interview session")
        raise
