"""Business logic for Dynamic Conversational Mock Interview engine with Personas."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from difflib import SequenceMatcher
import json
import logging
import random
import re
import threading
import time
from typing import Any, Dict, Iterator, List, Optional, Set, Tuple
import uuid

logger = logging.getLogger(__name__)
_INFLIGHT_OPENING_LOCK = threading.Lock()
_INFLIGHT_OPENING_SESSIONS: Set[str] = set()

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
    InterviewerPersona,
)
from app.services.profile_service import get_my_profile

PERSONA_INSTRUCTIONS: Dict[str, str] = {
    "HR Recruiter": (
        "Persona Style: Warm, structured HR Recruiter. Focus on motivation, communication clarity, "
        "role alignment, teamwork, cultural adaptability, and concise storytelling (STAR structure). "
        "Evaluation Priorities: clarity of expression, self-awareness, role motivation, and professionalism."
    ),
    "Technical Lead": (
        "Persona Style: Pragmatic Senior Technical Lead. Focus on hands-on engineering reasoning, "
        "architecture choices, debugging steps, testing, data modeling, and technical trade-offs. "
        "Evaluation Priorities: technical accuracy, depth of explanation, concrete implementation evidence, and edge-case thinking."
    ),
    "Hiring Manager": (
        "Persona Style: Outcome-oriented Hiring Manager. Focus on ownership, problem prioritization, "
        "impact on users or team goals, handling ambiguity, collaboration across stakeholders, and growth mindset. "
        "Evaluation Priorities: ownership, practical judgment, measurable or concrete outcomes, and role readiness."
    ),
}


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


INTERVIEW_FOCUS_ANGLES: Dict[str, List[str]] = {
    "Technical": [
        "real-world debugging, incident triage, and root-cause analysis",
        "system/component design trade-offs under realistic constraints",
        "code quality, automated testing, and preventing regressions",
        "data modeling, API contracts, and performance bottlenecks",
        "deep dive into an engineering decision from the candidate's own project",
        "security, error handling, and edge-case resilience in production",
    ],
    "Behavioral": [
        "navigating ambiguity and changing requirements under a deadline",
        "resolving technical or team disagreement constructively",
        "owning a mistake or production/project setback and lessons applied",
        "collaborating across roles or mentoring/helping a teammate",
        "learning an unfamiliar tool or domain rapidly to ship a deliverable",
    ],
    "HR": [
        "role motivation, career trajectory, and alignment with the target function",
        "communication clarity, feedback receptiveness, and team culture fit",
        "strengths, active growth areas, and self-directed learning habits",
        "handling workplace stress, competing priorities, and expectations",
    ],
    "Managerial": [
        "prioritizing competing deliverables when scope exceeds time",
        "aligning stakeholders with conflicting goals or expectations",
        "making a pragmatic trade-off between speed, quality, and user impact",
        "taking end-to-end ownership of an uncertain or cross-team initiative",
        "giving or receiving difficult feedback and unblocking a team member",
    ],
    "Mixed": [
        "hands-on project architecture and personal engineering contribution",
        "practical workplace debugging or problem-solving scenario",
        "prioritizing trade-offs under ambiguity and tight timelines",
        "cross-team collaboration, communication, and handling disagreement",
        "quality, testing, and learning from a past setback",
        "role motivation, ownership, and first-90-day impact",
    ],
}

_STOPWORDS: Set[str] = {
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "by", "can",
    "could", "did", "do", "does", "for", "from", "had", "has", "have", "how",
    "i", "if", "in", "into", "is", "it", "its", "me", "more", "most", "my",
    "of", "on", "one", "or", "our", "out", "role", "share", "should", "so",
    "some", "tell", "that", "the", "their", "them", "then", "there", "these",
    "they", "this", "those", "to", "walk", "was", "we", "were", "what", "when",
    "where", "which", "who", "why", "will", "with", "would", "you", "your",
}

_FORBIDDEN_META_PHRASES: Tuple[str, ...] = (
    "as an ai",
    "as a language model",
    "evaluation:",
    "relevance:",
    "clarity:",
    "completeness:",
    "feedback:",
    "score:",
    "rubric:",
)


def _normalize_question_key(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def _content_tokens(text: str) -> Set[str]:
    norm = _normalize_question_key(text)
    return {tok for tok in norm.split() if len(tok) > 2 and tok not in _STOPWORDS}


def _is_duplicate_question(candidate: str, existing_questions: List[str]) -> bool:
    """Detect exact and near-duplicate questions using normalized equality, Jaccard overlap, and SequenceMatcher."""
    cand_key = _normalize_question_key(candidate)
    if not cand_key or len(cand_key) < 12:
        return True
    cand_tokens = _content_tokens(candidate)

    for existing in existing_questions:
        ex_key = _normalize_question_key(existing)
        if not ex_key:
            continue
        if ex_key == cand_key:
            return True
        if SequenceMatcher(None, cand_key, ex_key).ratio() >= 0.72:
            return True
        ex_tokens = _content_tokens(existing)
        if cand_tokens and ex_tokens:
            union = cand_tokens | ex_tokens
            if union and (len(cand_tokens & ex_tokens) / len(union)) >= 0.58:
                return True
    return False


def _validate_generated_question(
    candidate: Optional[str],
    session_questions: List[str],
    recent_questions: Optional[List[str]] = None,
) -> Tuple[bool, Optional[str]]:
    """Validate that a generated question is well-formed, single-question, non-meta, and non-repeating."""
    text = (candidate or "").strip()
    if len(text) < 20:
        return False, "Question is too short or empty."
    if len(text) > 650:
        return False, "Question is too long; keep it concise (1-3 sentences)."
    if "?" not in text:
        return False, "Question must contain a clear question ending with '?'."
    if text.count("?") > 1:
        return False, "Ask only ONE question at a time (found multiple question marks)."
    lowered = text.lower()
    for phrase in _FORBIDDEN_META_PHRASES:
        if phrase in lowered:
            return False, f"Question leaked evaluation/meta phrasing ('{phrase}')."
    if _is_duplicate_question(text, session_questions):
        return False, "Question duplicates or closely paraphrases a question already asked in this session."
    if recent_questions and _is_duplicate_question(text, recent_questions):
        return False, "Question repeats or closely paraphrases a question from a recent prior session."
    return True, None


def _pick_focus_angle(interview_type: str, turn_index: int = 0) -> str:
    angles = INTERVIEW_FOCUS_ANGLES.get(interview_type) or INTERVIEW_FOCUS_ANGLES["Mixed"]
    if turn_index == 0:
        return random.choice(angles)
    return angles[(turn_index + random.randint(0, len(angles) - 1)) % len(angles)]


def _get_recent_student_questions(
    profile_id: str,
    exclude_session_id: Optional[str] = None,
    session_limit: int = 4,
    question_limit: int = 24,
) -> List[str]:
    """Fetch questions from the student's recent prior sessions to reduce cross-session repetition."""
    try:
        sess_resp = (
            supabase.table("interview_sessions")
            .select("id")
            .eq("profile_id", profile_id)
            .order("created_at", desc=True)
            .limit(session_limit + 1)
            .execute()
        )
        session_ids = [
            str(r["id"])
            for r in (sess_resp.data or [])
            if str(r.get("id") or "") and str(r.get("id")) != (exclude_session_id or "")
        ][:session_limit]
        if not session_ids:
            return []

        ans_resp = (
            supabase.table("interview_answers")
            .select("question_text")
            .in_("session_id", session_ids)
            .order("created_at", desc=True)
            .limit(question_limit)
            .execute()
        )
        seen: Set[str] = set()
        results: List[str] = []
        for row in ans_resp.data or []:
            q = (row.get("question_text") or "").strip()
            key = _normalize_question_key(q)
            if q and key and key not in seen:
                seen.add(key)
                results.append(q)
        return results
    except Exception:
        return []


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


def _build_student_context(
    current_user: AuthenticatedUser, profile_id: Optional[str] = None
) -> Optional[str]:
    """Build grounded candidate context from profile, saved skills, and optional saved resume metadata."""
    parts: List[str] = []
    resolved_profile_id = profile_id
    try:
        profile = get_my_profile(current_user)
        if profile:
            resolved_profile_id = resolved_profile_id or profile.id
            if profile.education_level:
                parts.append(f"Education: {profile.education_level}")
            if profile.course:
                parts.append(f"Course: {profile.course}")
            if profile.specialization:
                parts.append(f"Specialization: {profile.specialization}")
            if profile.graduation_year:
                parts.append(f"Graduation Year: {profile.graduation_year}")
            if profile.target_role:
                parts.append(f"Profile Target Role: {profile.target_role}")
            if profile.areas_of_interest:
                parts.append(f"Interests: {', '.join(profile.areas_of_interest[:6])}")
            if profile.technical_skills:
                parts.append(f"Profile Skills: {', '.join(profile.technical_skills[:12])}")
    except Exception:
        pass

    # Enrich with saved Skills Management records (with proficiency levels)
    if resolved_profile_id:
        try:
            skills_resp = (
                supabase.table("student_skills")
                .select("skill_name, category, proficiency")
                .eq("profile_id", resolved_profile_id)
                .limit(16)
                .execute()
            )
            skill_items = [
                f"{str(r.get('skill_name') or '').strip()} ({r.get('proficiency') or 'Listed'})"
                for r in (skills_resp.data or [])
                if str(r.get("skill_name") or "").strip()
            ]
            if skill_items:
                parts.append(f"Verified Skills Inventory: {', '.join(skill_items[:14])}")
        except Exception:
            pass

        # Optionally include latest saved resume extracted project titles if present
        try:
            res_resp = (
                supabase.table("resume_analyses")
                .select("extracted_data")
                .eq("profile_id", resolved_profile_id)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )
            if res_resp.data and isinstance(res_resp.data[0].get("extracted_data"), dict):
                extracted = res_resp.data[0]["extracted_data"]
                projects = extracted.get("projects")
                if isinstance(projects, list) and projects:
                    proj_snippets = [str(p).strip()[:120] for p in projects[:3] if str(p).strip()]
                    if proj_snippets:
                        parts.append(f"Resume Projects Mentioned: {'; '.join(proj_snippets)}")
        except Exception:
            pass

    return " | ".join(parts) if parts else None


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
    parent_order = row.get("parent_question_order")
    return InterviewAnswerData(
        id=str(row["id"]),
        session_id=str(row["session_id"]),
        question_order=int(row["question_order"]),
        question_text=row.get("question_text") or "",
        question_category=row.get("question_category"),
        is_follow_up=bool(row.get("is_follow_up", False)),
        parent_question_order=int(parent_order) if parent_order is not None else None,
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
        persona=row.get("persona") or "Technical Lead",
        status=row.get("status") or "In Progress",
        total_questions=int(row.get("total_questions") or 0),
        answered_questions=int(row.get("answered_questions") or 0),
        overall_feedback=row.get("overall_feedback"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _build_fallback_question_bank(
    target_role: str,
    interview_type: InterviewType,
    difficulty: InterviewDifficulty,
    persona: InterviewerPersona,
) -> List[Tuple[str, str]]:
    """Deterministic fallback question bank tailored to role, persona, type, and difficulty."""
    role = target_role.strip()
    level_hint = (
        "focusing on core fundamentals"
        if difficulty == "Beginner"
        else "including trade-offs, edge cases, and architectural reasoning"
        if difficulty == "Advanced"
        else "with concrete examples from your projects or coursework"
    )

    technical_bank: List[Tuple[str, str]] = [
        (
            "Technical",
            f"Walk through a technical project you built that best demonstrates your readiness for a {role} role, {level_hint}.",
        ),
        (
            "Technical",
            f"How do you diagnose and resolve a difficult bug or performance bottleneck when working on {role} tasks?",
        ),
        (
            "Technical",
            f"Explain a key design or implementation choice you made in a recent project and what alternatives you considered.",
        ),
        (
            "Technical",
            f"How do you test, validate, and maintain reliability in your {role} work?",
        ),
        (
            "Technical",
            f"Which core tools or frameworks are most important for a {role}, and how have you applied them hands-on?",
        ),
    ]

    behavioral_bank: List[Tuple[str, str]] = [
        (
            "Behavioral",
            "Tell me about a time you faced an ambiguous requirement or tight deadline. How did you prioritize and deliver?",
        ),
        (
            "Behavioral",
            "Describe a situation where you disagreed with a teammate on an approach. How did you work through it constructively?",
        ),
        (
            "Behavioral",
            "Share a specific mistake or setback from a project and what you changed afterward.",
        ),
        (
            "Behavioral",
            "Tell me about a time you had to learn an unfamiliar technology or domain quickly to complete a deliverable.",
        ),
    ]

    hr_bank: List[Tuple[str, str]] = [
        (
            "HR",
            f"What motivated you to pursue a {role} career, and what kind of work excites you most?",
        ),
        (
            "HR",
            f"What are your strongest skills for a {role} position, and what area are you actively working to strengthen?",
        ),
        (
            "HR",
            "What do you hope to learn and contribute during your first 6 to 12 months in an early-career role?",
        ),
        (
            "HR",
            "Describe the team environment and feedback style that helps you perform at your best.",
        ),
    ]

    managerial_bank: List[Tuple[str, str]] = [
        (
            "Managerial",
            f"Suppose two critical {role} deliverables are due in the same sprint and you cannot finish both at full scope—how would you decide what to prioritize and communicate it?",
        ),
        (
            "Managerial",
            "Tell me about a time you had to align teammates or stakeholders who had conflicting expectations on a project—how did you reach a decision?",
        ),
        (
            "Managerial",
            f"Imagine a teammate on a {role} project is repeatedly missing milestones—how would you handle that conversation while keeping delivery on track?",
        ),
        (
            "Managerial",
            "Describe a practical trade-off you had to make between shipping quickly and building a cleaner long-term solution—how did you evaluate the risk?",
        ),
    ]

    if interview_type == "Technical":
        return technical_bank + behavioral_bank
    if interview_type == "Behavioral":
        return behavioral_bank + hr_bank
    if interview_type == "HR":
        return hr_bank + behavioral_bank
    if interview_type == "Managerial":
        return managerial_bank + behavioral_bank + hr_bank

    if persona == "HR Recruiter":
        return [
            hr_bank[0],
            behavioral_bank[0],
            hr_bank[1],
            behavioral_bank[1],
            technical_bank[0],
            hr_bank[2],
            behavioral_bank[2],
            hr_bank[3],
        ]
    if persona == "Hiring Manager":
        return [
            behavioral_bank[0],
            technical_bank[0],
            behavioral_bank[1],
            technical_bank[2],
            hr_bank[1],
            behavioral_bank[2],
            technical_bank[3],
            hr_bank[2],
        ]
    return [
        technical_bank[0],
        technical_bank[1],
        behavioral_bank[0],
        technical_bank[2],
        technical_bank[3],
        behavioral_bank[1],
        hr_bank[0],
        technical_bank[4],
    ]


def _pick_non_repeating_fallback(
    target_role: str,
    interview_type: InterviewType,
    difficulty: InterviewDifficulty,
    persona: InterviewerPersona,
    existing_questions: List[str],
    recent_questions: Optional[List[str]] = None,
) -> Tuple[str, str]:
    """Emergency fallback used ONLY when Gemini is unavailable or fails after retry."""
    bank = list(_build_fallback_question_bank(target_role, interview_type, difficulty, persona))
    random.shuffle(bank)
    combined_avoid = list(existing_questions) + list(recent_questions or [])
    for cat, q_text in bank:
        if not _is_duplicate_question(q_text, combined_avoid):
            return cat, q_text
    for cat, q_text in bank:
        if not _is_duplicate_question(q_text, existing_questions):
            return cat, q_text
    idx = len(existing_questions) + 1
    return (
        interview_type if interview_type != "Mixed" else "Technical",
        f"Walk me through another concrete {target_role} scenario where you had to weigh trade-offs and justify your decision (topic {idx})?",
    )


def _get_gemini_provider() -> Optional[GeminiAIProvider]:
    try:
        provider = get_ai_provider(get_settings())
        if isinstance(provider, GeminiAIProvider) and provider.is_configured():
            return provider
    except Exception:
        return None
    return None


def _insert_session_row_safe(session_insert: Dict[str, Any]):
    try:
        return supabase.table("interview_sessions").insert(session_insert).execute()
    except Exception as exc:
        msg = str(exc)
        fallback = dict(session_insert)
        changed = False
        if "persona" in msg and "persona" in fallback:
            fallback.pop("persona", None)
            changed = True
        if (
            "interview_type" in msg
            and fallback.get("interview_type") == "Managerial"
        ):
            # Fallback if interview_managerial_type_migration.sql has not been applied yet
            fallback["interview_type"] = "Behavioral"
            changed = True
        if changed:
            return supabase.table("interview_sessions").insert(fallback).execute()
        raise


def _insert_answer_row_safe(answer_insert: Dict[str, Any]):
    try:
        return supabase.table("interview_answers").insert(answer_insert).execute()
    except Exception as exc:
        msg = str(exc)
        if "is_follow_up" in msg or "parent_question_order" in msg:
            fallback = {
                k: v
                for k, v in answer_insert.items()
                if k not in {"is_follow_up", "parent_question_order"}
            }
            return supabase.table("interview_answers").insert(fallback).execute()
        raise


def _fetch_startup_context(
    current_user: AuthenticatedUser,
) -> Tuple[Optional[str], Optional[str], List[str], float]:
    """Fetch profile ID, compact essential candidate context, and recent questions with minimal DB round-trips."""
    t0 = time.perf_counter()
    prof_resp = (
        supabase.table("student_profiles")
        .select("id, course, specialization")
        .eq("user_id", current_user.id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not prof_resp.data:
        return None, None, [], (time.perf_counter() - t0) * 1000.0

    profile_row = prof_resp.data[0]
    profile_id = str(profile_row["id"])

    def _load_skills() -> List[str]:
        try:
            resp = (
                supabase.table("student_skills")
                .select("skill_name")
                .eq("profile_id", profile_id)
                .limit(10)
                .execute()
            )
            return [
                str(r.get("skill_name") or "").strip()
                for r in (resp.data or [])
                if str(r.get("skill_name") or "").strip()
            ]
        except Exception as exc:
            logger.warning("interview_start_context skills_load_failed err=%s", type(exc).__name__)
            return []

    def _load_resume_projects() -> List[str]:
        try:
            resp = (
                supabase.table("resume_analyses")
                .select("extracted_data")
                .eq("profile_id", profile_id)
                .order("created_at", desc=True)
                .limit(1)
                .execute()
            )
            if resp.data and isinstance(resp.data[0].get("extracted_data"), dict):
                projects = resp.data[0]["extracted_data"].get("projects")
                if isinstance(projects, list):
                    return [str(p).strip()[:90] for p in projects[:2] if str(p).strip()]
        except Exception as exc:
            logger.warning("interview_start_context resume_load_failed err=%s", type(exc).__name__)
        return []

    def _load_recent_qs() -> List[str]:
        return _get_recent_student_questions(
            profile_id, session_limit=2, question_limit=6
        )

    with ThreadPoolExecutor(max_workers=3) as pool:
        f_skills = pool.submit(_load_skills)
        f_projects = pool.submit(_load_resume_projects)
        f_recent = pool.submit(_load_recent_qs)
        inventory_skills = f_skills.result()
        resume_projects = f_projects.result()
        recent_questions = f_recent.result()

    # Deduplicate skills while preserving order (essential context only)
    merged_skills: List[str] = []
    seen_lower: Set[str] = set()
    for skill in inventory_skills:
        low = skill.lower()
        if low not in seen_lower:
            seen_lower.add(low)
            merged_skills.append(skill)

    parts: List[str] = []
    if merged_skills:
        parts.append(f"Skills: {', '.join(merged_skills[:10])}")
    if resume_projects:
        parts.append(f"Projects: {'; '.join(resume_projects[:2])}")

    context_str = " | ".join(parts) if parts else None
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return profile_id, context_str, recent_questions, elapsed_ms


def _acquire_opening_slot(session_id: str) -> bool:
    with _INFLIGHT_OPENING_LOCK:
        if session_id in _INFLIGHT_OPENING_SESSIONS:
            return False
        _INFLIGHT_OPENING_SESSIONS.add(session_id)
        return True


def _release_opening_slot(session_id: str) -> None:
    with _INFLIGHT_OPENING_LOCK:
        _INFLIGHT_OPENING_SESSIONS.discard(session_id)


def _get_existing_opening_answers(session_id: str) -> List[InterviewAnswerData]:
    resp = (
        supabase.table("interview_answers")
        .select("*")
        .eq("session_id", session_id)
        .order("question_order", desc=False)
        .execute()
    )
    return [_to_answer_data(r) for r in (resp.data or [])]


def _ensure_or_create_interview_session(
    current_user: AuthenticatedUser,
    owned_profile_id: str,
    payload: InterviewSessionCreate,
) -> Tuple[Dict[str, Any], bool]:
    """Reuse an owned session on retry (when session_id is supplied) or create a new session once."""
    if payload.session_id is not None:
        existing_row = _get_owned_session_row(current_user, str(payload.session_id))
        return existing_row, False

    now_iso = datetime.now(timezone.utc).isoformat()
    session_insert = {
        "profile_id": owned_profile_id,
        "target_role": payload.target_role,
        "interview_type": payload.interview_type,
        "difficulty": payload.difficulty,
        "persona": payload.persona,
        "status": "In Progress",
        "total_questions": payload.question_count,
        "answered_questions": 0,
        "overall_feedback": None,
        "updated_at": now_iso,
    }
    sess_resp = _insert_session_row_safe(session_insert)
    if not sess_resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Interview session could not be created.",
        )

    session_row = sess_resp.data[0]
    session_row.setdefault("persona", payload.persona)
    return session_row, True


def _save_opening_question_for_session(
    session_row: Dict[str, Any],
    q_cat: str,
    q_text: str,
) -> InterviewSessionDetailData:
    """Attach question_order=1 to an existing session idempotently (no duplicate rows)."""
    session_id = str(session_row["id"])
    existing_answers = _get_existing_opening_answers(session_id)
    if existing_answers:
        session_data = _to_session_data(session_row)
        return InterviewSessionDetailData(**session_data.model_dump(), answers=existing_answers)

    ans_resp = _insert_answer_row_safe(
        {
            "session_id": session_id,
            "question_order": 1,
            "question_text": q_text,
            "question_category": q_cat,
            "is_follow_up": False,
            "parent_question_order": None,
            "answer_text": None,
            "feedback_status": "pending",
            "feedback": None,
            "answered_at": None,
        }
    )
    answers = [_to_answer_data(r) for r in (ans_resp.data or [])]
    session_data = _to_session_data(session_row)
    return InterviewSessionDetailData(**session_data.model_dump(), answers=answers)


def _persist_new_interview_session(
    owned_profile_id: str,
    payload: InterviewSessionCreate,
    q_cat: str,
    q_text: str,
) -> InterviewSessionDetailData:
    """Persist a newly started session and its single opening question."""
    now_iso = datetime.now(timezone.utc).isoformat()
    session_insert = {
        "profile_id": owned_profile_id,
        "target_role": payload.target_role,
        "interview_type": payload.interview_type,
        "difficulty": payload.difficulty,
        "persona": payload.persona,
        "status": "In Progress",
        "total_questions": payload.question_count,
        "answered_questions": 0,
        "overall_feedback": None,
        "updated_at": now_iso,
    }
    sess_resp = _insert_session_row_safe(session_insert)
    if not sess_resp.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Interview session could not be created.",
        )

    session_row = sess_resp.data[0]
    session_row.setdefault("persona", payload.persona)
    return _save_opening_question_for_session(session_row, q_cat=q_cat, q_text=q_text)


def start_interview_session(
    current_user: AuthenticatedUser, payload: InterviewSessionCreate
) -> InterviewSessionDetailData:
    """Create (or reuse on retry) a mock interview session and generate ONE dynamic Gemini opening question."""
    t_total_start = time.perf_counter()
    locked_session_id: Optional[str] = None
    try:
        owned_profile_id, student_context, recent_questions, context_ms = (
            _fetch_startup_context(current_user)
        )
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please complete and save your Student Profile before starting a mock interview.",
            )

        session_row, _created_new = _ensure_or_create_interview_session(
            current_user, owned_profile_id, payload
        )
        session_id = str(session_row["id"])

        # Prevent duplicate opening-question Gemini calls for the same session
        existing_answers = _get_existing_opening_answers(session_id)
        if existing_answers:
            session_data = _to_session_data(session_row)
            return InterviewSessionDetailData(
                **session_data.model_dump(), answers=existing_answers
            )

        if not _acquire_opening_slot(session_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Opening question generation is already in progress for this session.",
            )
        locked_session_id = session_id

        t_prep_start = time.perf_counter()
        provider = _get_gemini_provider()
        if provider is None:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Gemini AI is not configured. Please check AI_API_KEY in backend/.env.",
            )
        focus_angle = _pick_focus_angle(payload.interview_type, turn_index=0)
        prompt_prep_ms = (time.perf_counter() - t_prep_start) * 1000.0

        t_gemini_start = time.perf_counter()
        opening, err_code, err_msg = provider.generate_opening_question_with_status(
            target_role=payload.target_role,
            interview_type=payload.interview_type,
            difficulty=payload.difficulty,
            persona=payload.persona,
            student_context=student_context,
            recent_questions=recent_questions,
            focus_angle=focus_angle,
        )
        gemini_ms = (time.perf_counter() - t_gemini_start) * 1000.0

        if opening is None:
            if err_code == "GEMINI_TIMEOUT":
                http_status = status.HTTP_504_GATEWAY_TIMEOUT
            elif err_code in {
                "GEMINI_RATE_LIMIT",
                "GEMINI_RATE_LIMIT_RPM",
                "GEMINI_RATE_LIMIT_TPM",
                "GEMINI_QUOTA_EXHAUSTED",
            }:
                http_status = status.HTTP_429_TOO_MANY_REQUESTS
            else:
                http_status = status.HTTP_503_SERVICE_UNAVAILABLE
            raise HTTPException(
                status_code=http_status,
                detail=err_msg or "Unable to generate opening interview question. Please retry.",
            )

        q_cat, q_text = opening
        t_save_start = time.perf_counter()
        detail = _save_opening_question_for_session(
            session_row=session_row,
            q_cat=q_cat,
            q_text=q_text,
        )
        db_save_ms = (time.perf_counter() - t_save_start) * 1000.0
        total_ms = (time.perf_counter() - t_total_start) * 1000.0
        logger.info(
            "interview_start timings_ms context=%.1f prep=%.1f gemini=%.1f db_save=%.1f total=%.1f",
            context_ms,
            prompt_prep_ms,
            gemini_ms,
            db_save_ms,
            total_ms,
        )
        return detail
    except Exception as exc:
        _handle_db_error(exc, "start interview session")
        raise
    finally:
        if locked_session_id:
            _release_opening_slot(locked_session_id)


def stream_interview_session_start(
    current_user: AuthenticatedUser, payload: InterviewSessionCreate
) -> Iterator[str]:
    """Stream ONE Gemini opening question as NDJSON events, preserving session on retry without duplicates."""
    t_total_start = time.perf_counter()
    stage = "fetch_context"
    locked_session_id: Optional[str] = None
    session_id: Optional[str] = str(payload.session_id) if payload.session_id else None
    try:
        owned_profile_id, student_context, recent_questions, context_ms = (
            _fetch_startup_context(current_user)
        )
        if not owned_profile_id:
            yield json.dumps(
                {
                    "type": "error",
                    "code": "PROFILE_REQUIRED",
                    "retryable": False,
                    "message": "Please complete and save your Student Profile before starting a mock interview.",
                }
            ) + "\n"
            return

        stage = "ensure_session"
        session_row, created_new = _ensure_or_create_interview_session(
            current_user, owned_profile_id, payload
        )
        session_id = str(session_row["id"])

        # If this session already has Q1, return it immediately with 0 Gemini calls
        existing_answers = _get_existing_opening_answers(session_id)
        if existing_answers:
            session_data = _to_session_data(session_row)
            detail = InterviewSessionDetailData(
                **session_data.model_dump(), answers=existing_answers
            )
            yield json.dumps(
                {
                    "type": "done",
                    "data": detail.model_dump(),
                    "timings": {
                        "context_ms": round(context_ms, 1),
                        "gemini_ms": 0.0,
                        "total_ms": round((time.perf_counter() - t_total_start) * 1000.0, 1),
                    },
                }
            ) + "\n"
            return

        if not _acquire_opening_slot(session_id):
            yield json.dumps(
                {
                    "type": "error",
                    "code": "OPENING_IN_PROGRESS",
                    "session_id": session_id,
                    "retryable": True,
                    "retry_after_seconds": 3,
                    "message": "Your opening question is already being prepared. Please wait a moment.",
                }
            ) + "\n"
            return
        locked_session_id = session_id

        stage = "init_provider"
        t_prep_start = time.perf_counter()
        provider = _get_gemini_provider()
        if provider is None:
            yield json.dumps(
                {
                    "type": "error",
                    "code": "AI_NOT_CONFIGURED",
                    "session_id": session_id,
                    "retryable": False,
                    "message": "Gemini AI is not configured. Please check AI_API_KEY in backend/.env.",
                }
            ) + "\n"
            return

        focus_angle = _pick_focus_angle(payload.interview_type, turn_index=0)
        prompt_prep_ms = (time.perf_counter() - t_prep_start) * 1000.0

        yield json.dumps(
            {
                "type": "status",
                "stage": "session_ready",
                "session_id": session_id,
                "created_new": created_new,
                "timings": {
                    "context_ms": round(context_ms, 1),
                    "prompt_prep_ms": round(prompt_prep_ms, 1),
                },
            }
        ) + "\n"

        stage = "gemini_stream"
        t_gemini_start = time.perf_counter()
        ttft_ms: Optional[float] = None
        chunks: List[str] = []
        try:
            for piece in provider.stream_opening_question(
                target_role=payload.target_role,
                interview_type=payload.interview_type,
                difficulty=payload.difficulty,
                persona=payload.persona,
                student_context=student_context,
                recent_questions=recent_questions,
                focus_angle=focus_angle,
            ):
                if ttft_ms is None:
                    ttft_ms = (time.perf_counter() - t_gemini_start) * 1000.0
                chunks.append(piece)
                yield json.dumps({"type": "delta", "text": piece}) + "\n"
        except Exception as exc:
            gemini_ms = (time.perf_counter() - t_gemini_start) * 1000.0
            err_info = provider.classify_gemini_error(exc)
            logger.warning(
                "interview_stream_start stage=%s session_id=%s status_code=%s failure_category=%s retryable=%s retry_after_sec=%s gemini_ms=%.1f",
                stage,
                session_id,
                err_info.http_status,
                err_info.code,
                err_info.retryable,
                err_info.retry_after_seconds,
                gemini_ms,
            )
            yield json.dumps(
                {
                    "type": "error",
                    "code": err_info.code,
                    "session_id": session_id,
                    "retryable": err_info.retryable,
                    "retry_after_seconds": err_info.retry_after_seconds,
                    "message": err_info.message,
                    "timings": {
                        "context_ms": round(context_ms, 1),
                        "prompt_prep_ms": round(prompt_prep_ms, 1),
                        "gemini_ms": round(gemini_ms, 1),
                        "total_ms": round((time.perf_counter() - t_total_start) * 1000.0, 1),
                    },
                }
            ) + "\n"
            return

        gemini_ms = (time.perf_counter() - t_gemini_start) * 1000.0
        q_text = provider._clean_opening_question_text("".join(chunks))
        if len(q_text) < 10:
            logger.warning(
                "interview_stream_start stage=%s session_id=%s failure_category=GEMINI_EMPTY text_len=%d",
                stage,
                session_id,
                len(q_text),
            )
            yield json.dumps(
                {
                    "type": "error",
                    "code": "GEMINI_EMPTY",
                    "session_id": session_id,
                    "retryable": True,
                    "message": "Gemini returned an empty response. Please click Retry.",
                    "timings": {
                        "context_ms": round(context_ms, 1),
                        "prompt_prep_ms": round(prompt_prep_ms, 1),
                        "gemini_ms": round(gemini_ms, 1),
                    },
                }
            ) + "\n"
            return

        stage = "persist_opening_question"
        q_cat = (
            payload.interview_type
            if payload.interview_type != "Mixed"
            else "Technical"
        )
        t_save_start = time.perf_counter()
        detail = _save_opening_question_for_session(
            session_row=session_row,
            q_cat=q_cat,
            q_text=q_text,
        )
        db_save_ms = (time.perf_counter() - t_save_start) * 1000.0
        total_ms = (time.perf_counter() - t_total_start) * 1000.0
        timings = {
            "context_ms": round(context_ms, 1),
            "prompt_prep_ms": round(prompt_prep_ms, 1),
            "gemini_ttft_ms": round(ttft_ms, 1) if ttft_ms is not None else round(gemini_ms, 1),
            "gemini_ms": round(gemini_ms, 1),
            "db_save_ms": round(db_save_ms, 1),
            "total_ms": round(total_ms, 1),
        }
        logger.info("interview_stream_start session_id=%s timings=%s", session_id, timings)
        yield json.dumps(
            {
                "type": "done",
                "data": detail.model_dump(),
                "timings": timings,
            }
        ) + "\n"
    except HTTPException as exc:
        logger.warning(
            "interview_stream_start stage=%s session_id=%s http_status=%s detail=%s",
            stage,
            session_id,
            exc.status_code,
            exc.detail,
        )
        yield json.dumps(
            {
                "type": "error",
                "code": "HTTP_ERROR",
                "session_id": session_id,
                "retryable": exc.status_code >= 500 or exc.status_code == 429,
                "message": str(exc.detail),
            }
        ) + "\n"
    except Exception as exc:
        logger.exception(
            "interview_stream_start stage=%s session_id=%s unhandled_exc=%s",
            stage,
            session_id,
            type(exc).__name__,
        )
        yield json.dumps(
            {
                "type": "error",
                "code": "START_FAILED",
                "session_id": session_id,
                "retryable": True,
                "message": f"Failed to start mock interview session at stage '{stage}'. Please retry.",
            }
        ) + "\n"
    finally:
        if locked_session_id:
            _release_opening_slot(locked_session_id)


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
    """Return owned interview session with ordered questions, follow-ups, answers, and feedback."""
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
) -> Tuple[InterviewAnswerData, Optional[InterviewAnswerData], bool]:
    """Save answer, evaluate with Gemini, and generate either 1 contextual follow-up or next main question."""
    try:
        session_row = _get_owned_session_row(current_user, session_id)
        if session_row.get("status") == "Completed":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot submit answers to a completed interview session.",
            )

        all_ans_resp = (
            supabase.table("interview_answers")
            .select("*")
            .eq("session_id", session_id)
            .order("question_order", desc=False)
            .execute()
        )
        all_rows = sorted(
            all_ans_resp.data or [],
            key=lambda r: int(r.get("question_order") or 0),
        )

        target_row = next(
            (r for r in all_rows if int(r["question_order"]) == payload.question_order),
            None,
        )
        if not target_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Interview question not found in this session.",
            )

        if target_row.get("answer_text"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An answer has already been submitted for this question.",
            )

        persona: InterviewerPersona = (
            session_row.get("persona")
            if session_row.get("persona") in PERSONA_INSTRUCTIONS
            else "Technical Lead"
        )
        persona_instructions = PERSONA_INSTRUCTIONS[persona]
        target_role = session_row.get("target_role") or ""
        interview_type: InterviewType = (
            session_row.get("interview_type")
            if session_row.get("interview_type")
            in {"Technical", "Behavioral", "HR", "Managerial", "Mixed"}
            else "Mixed"
        )
        difficulty: InterviewDifficulty = (
            session_row.get("difficulty")
            if session_row.get("difficulty") in {"Beginner", "Intermediate", "Advanced"}
            else "Intermediate"
        )
        total_main_questions = int(session_row.get("total_questions") or 5)
        owned_profile_id = str(session_row["profile_id"])

        # Conversation history (prior answered turns only) & anti-repetition lists
        conversation_history = [
            (str(r.get("question_text") or ""), str(r.get("answer_text") or ""))
            for r in all_rows
            if isinstance(r.get("answer_text"), str) and r["answer_text"].strip()
        ]
        previous_questions = [str(r.get("question_text") or "") for r in all_rows]
        recent_session_questions = _get_recent_student_questions(
            owned_profile_id, exclude_session_id=session_id
        )
        student_context = _build_student_context(current_user, profile_id=owned_profile_id)

        # Enforce max 1 follow-up per main question
        current_is_follow_up = bool(target_row.get("is_follow_up", False))
        existing_follow_up_parents = {
            int(r["parent_question_order"])
            for r in all_rows
            if r.get("is_follow_up") and r.get("parent_question_order") is not None
        }
        allow_follow_up = (
            not current_is_follow_up
            and payload.question_order not in existing_follow_up_parents
        )

        # Count how many main questions already exist in the session
        main_rows = [r for r in all_rows if not bool(r.get("is_follow_up", False))]
        unanswered_other_rows = [
            r
            for r in all_rows
            if int(r["question_order"]) != payload.question_order
            and not (isinstance(r.get("answer_text"), str) and r["answer_text"].strip())
        ]
        remaining_main = max(0, total_main_questions - len(main_rows))
        need_next_main = remaining_main > 0 and not unanswered_other_rows

        provider = _get_gemini_provider()

        # STEP 1 (Separate Evaluator): Evaluate the submitted answer independently of interviewer dialogue
        if provider is not None:
            fb_status, evaluation, err_msg = provider.evaluate_interview_answer(
                target_role=target_role,
                interview_type=interview_type,
                difficulty=difficulty,
                question_text=str(target_row.get("question_text") or ""),
                answer_text=payload.answer_text,
                persona=persona,
                persona_instructions=persona_instructions,
                question_category=target_row.get("question_category"),
            )
            if fb_status == "evaluated" and evaluation is not None:
                if not evaluation.actionable_suggestions and evaluation.actionable_tip:
                    evaluation.actionable_suggestions = [evaluation.actionable_tip]
                elif evaluation.actionable_suggestions and not evaluation.actionable_tip:
                    evaluation.actionable_tip = evaluation.actionable_suggestions[0]
                feedback_json: Optional[Dict[str, Any]] = evaluation.model_dump()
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
            .eq("id", str(target_row["id"]))
            .eq("session_id", session_id)
            .execute()
        )
        if not update_resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Answer could not be saved.",
            )

        saved_answer = _to_answer_data(update_resp.data[0])

        # STEP 2 (Separate Interviewer): Dynamically generate context-aware follow-up or next main question
        next_question_data: Optional[InterviewAnswerData] = None
        if not unanswered_other_rows and (allow_follow_up or need_next_main):
            next_order = max(int(r["question_order"]) for r in all_rows) + 1
            focus_angle = _pick_focus_angle(interview_type, turn_index=len(main_rows))

            chosen_is_follow_up = False
            chosen_text: Optional[str] = None
            chosen_category: Optional[str] = None

            if provider is not None:
                rejection_reason: Optional[str] = None
                for _attempt in range(2):
                    plan = provider.plan_next_interview_question(
                        target_role=target_role,
                        interview_type=interview_type,
                        difficulty=difficulty,
                        persona=persona,
                        persona_instructions=persona_instructions,
                        current_question=str(target_row.get("question_text") or ""),
                        answer_text=payload.answer_text,
                        conversation_history=conversation_history,
                        previous_questions=previous_questions,
                        allow_follow_up=allow_follow_up,
                        need_next_main=need_next_main,
                        remaining_main_questions=remaining_main,
                        student_context=student_context,
                        recent_session_questions=recent_session_questions,
                        focus_angle=focus_angle,
                        rejection_reason=rejection_reason,
                    )
                    if plan is None:
                        break

                    if allow_follow_up and plan.should_ask_follow_up and plan.follow_up_question:
                        ok, reason = _validate_generated_question(
                            plan.follow_up_question,
                            session_questions=previous_questions,
                            recent_questions=None,  # follow-ups only checked against current session
                        )
                        if ok:
                            chosen_is_follow_up = True
                            chosen_text = plan.follow_up_question.strip()
                            chosen_category = "Follow-Up"
                            break
                        rejection_reason = reason
                    elif need_next_main and plan.next_main_question:
                        ok, reason = _validate_generated_question(
                            plan.next_main_question,
                            session_questions=previous_questions,
                            recent_questions=recent_session_questions,
                        )
                        if ok:
                            chosen_is_follow_up = False
                            chosen_text = plan.next_main_question.strip()
                            chosen_category = (plan.next_question_category or "").strip() or (
                                interview_type if interview_type != "Mixed" else "Technical"
                            )
                            break
                        rejection_reason = reason
                        focus_angle = _pick_focus_angle(
                            interview_type, turn_index=len(main_rows) + 1
                        )
                    elif not need_next_main:
                        # Valid decision: no follow-up needed and all main questions are done
                        break
                    else:
                        rejection_reason = "Provide a clear next_main_question when should_ask_follow_up is false."

            if chosen_text is not None:
                ins = _insert_answer_row_safe(
                    {
                        "session_id": session_id,
                        "question_order": next_order,
                        "question_text": chosen_text,
                        "question_category": chosen_category,
                        "is_follow_up": chosen_is_follow_up,
                        "parent_question_order": payload.question_order
                        if chosen_is_follow_up
                        else None,
                        "answer_text": None,
                        "feedback_status": "pending",
                        "feedback": None,
                        "answered_at": None,
                    }
                )
                if ins.data:
                    next_question_data = _to_answer_data(ins.data[0])
            elif need_next_main:
                # Emergency fallback only when Gemini is unavailable or failed after retry
                fb_cat, fb_text = _pick_non_repeating_fallback(
                    target_role,
                    interview_type,
                    difficulty,
                    persona,
                    previous_questions,
                    recent_questions=recent_session_questions,
                )
                ins = _insert_answer_row_safe(
                    {
                        "session_id": session_id,
                        "question_order": next_order,
                        "question_text": fb_text,
                        "question_category": fb_cat,
                        "is_follow_up": False,
                        "parent_question_order": None,
                        "answer_text": None,
                        "feedback_status": "pending",
                        "feedback": None,
                        "answered_at": None,
                    }
                )
                if ins.data:
                    next_question_data = _to_answer_data(ins.data[0])

        # Count answered MAIN questions so answered_questions <= total_questions always holds
        answered_main_count = sum(
            1
            for r in main_rows
            if (
                int(r["question_order"]) == payload.question_order
                or (isinstance(r.get("answer_text"), str) and r["answer_text"].strip())
            )
        )
        answered_main_count = min(answered_main_count, total_main_questions)

        supabase.table("interview_sessions").update(
            {
                "answered_questions": answered_main_count,
                "updated_at": now_iso,
            }
        ).eq("id", session_id).execute()

        session_ready = (
            next_question_data is None
            and not unanswered_other_rows
            and answered_main_count >= total_main_questions
        )
        return saved_answer, next_question_data, session_ready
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
        answer_rows = sorted(
            ans_resp.data or [],
            key=lambda r: int(r.get("question_order") or 0),
        )
        qa_pairs = [
            (str(r.get("question_text") or ""), str(r.get("answer_text") or ""))
            for r in answer_rows
            if isinstance(r.get("answer_text"), str) and r["answer_text"].strip()
        ]
        total_main = int(session_row.get("total_questions") or 0)
        answered_main = min(
            sum(
                1
                for r in answer_rows
                if not bool(r.get("is_follow_up", False))
                and isinstance(r.get("answer_text"), str)
                and r["answer_text"].strip()
            ),
            total_main,
        )

        overall_feedback_json: Optional[Dict[str, Any]] = None
        provider = _get_gemini_provider()
        if provider is not None and qa_pairs:
            overall, _err = provider.summarize_interview_session(
                target_role=session_row.get("target_role") or "",
                interview_type=session_row.get("interview_type") or "Mixed",
                difficulty=session_row.get("difficulty") or "Intermediate",
                qa_pairs=qa_pairs,
                persona=session_row.get("persona") or "Technical Lead",
            )
            if overall is not None:
                overall_feedback_json = overall.model_dump()

        now_iso = datetime.now(timezone.utc).isoformat()
        upd_resp = (
            supabase.table("interview_sessions")
            .update(
                {
                    "status": "Completed",
                    "answered_questions": answered_main,
                    "overall_feedback": overall_feedback_json,
                    "updated_at": now_iso,
                }
            )
            .eq("id", session_id)
            .execute()
        )
        updated_session = (
            upd_resp.data[0]
            if upd_resp.data
            else {
                **session_row,
                "status": "Completed",
                "answered_questions": answered_main,
                "overall_feedback": overall_feedback_json,
                "updated_at": now_iso,
            }
        )

        answers = [_to_answer_data(r) for r in answer_rows]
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
