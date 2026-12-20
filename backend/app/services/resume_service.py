"""Business logic for authenticated Resume Builder, Analyzer, Storage, and Career Matching."""

from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from fastapi import HTTPException, status

from app.ai.providers.gemini_provider import get_cached_gemini_provider
from app.core.auth import AuthenticatedUser
from app.core.config import Settings, get_settings
from app.database import supabase
from app.schemas.resume import (
    CareerMatchResult,
    ExtractedResumeData,
    GeminiAnalysisBlock,
    ResumeAnalysisResult,
    ResumeContent,
    ResumeCreate,
    ResumeData,
    ResumeUpdate,
    SaveAnalysisRequest,
    SavedAnalysisData,
)
from app.services.resume_parser import (
    evaluate_resume_quality,
    extract_text_from_pdf,
    match_resume_to_role,
    parse_resume_text,
)

RESUME_STORAGE_BUCKET = "resumes"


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
                "Resume database tables are not set up yet. "
                "Please run backend/sql/resume_tables.sql in the Supabase SQL Editor."
            ),
        ) from exc
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Failed to {action}.",
    ) from exc


def _get_student_profile_id(current_user: AuthenticatedUser) -> Optional[str]:
    """Resolve the authenticated student's own student_profiles.id."""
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


def _to_resume_data(row: Dict[str, Any]) -> ResumeData:
    raw_content = row.get("content") or {}
    content = (
        raw_content
        if isinstance(raw_content, ResumeContent)
        else ResumeContent.model_validate(raw_content)
    )
    return ResumeData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        title=row.get("title") or "Untitled Resume",
        template=row.get("template") or "classic",
        content=content,
        source_type=row.get("source_type") or "builder",
        storage_path=row.get("storage_path"),
        file_name=row.get("file_name"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _to_analysis_data(row: Dict[str, Any]) -> SavedAnalysisData:
    raw_extracted = row.get("extracted_data") or {}
    extracted = (
        raw_extracted
        if isinstance(raw_extracted, ExtractedResumeData)
        else ExtractedResumeData.model_validate(raw_extracted)
    )
    raw_match = row.get("career_match")
    career_match = None
    if raw_match:
        career_match = (
            raw_match
            if isinstance(raw_match, CareerMatchResult)
            else CareerMatchResult.model_validate(raw_match)
        )
    raw_gemini = row.get("gemini_analysis")
    gemini_analysis = None
    if raw_gemini:
        gemini_analysis = (
            raw_gemini
            if isinstance(raw_gemini, GeminiAnalysisBlock)
            else GeminiAnalysisBlock.model_validate(raw_gemini)
        )
    return SavedAnalysisData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        resume_id=str(row["resume_id"]) if row.get("resume_id") else None,
        file_name=row.get("file_name") or "resume.pdf",
        storage_path=row.get("storage_path"),
        extracted_data=extracted,
        missing_sections=list(row.get("missing_sections") or []),
        unclear_items=list(row.get("unclear_items") or []),
        suggestions=list(row.get("suggestions") or []),
        target_role=row.get("target_role"),
        career_match=career_match,
        ai_feedback_status=row.get("ai_feedback_status") or "unconfigured",
        gemini_analysis=gemini_analysis,
        created_at=row.get("created_at"),
    )


def _get_owned_resume_row(
    current_user: AuthenticatedUser, resume_id: str
) -> Dict[str, Any]:
    owned_profile_id = _get_student_profile_id(current_user)
    if not owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this resume.",
        )

    resp = (
        supabase.table("resumes")
        .select("*")
        .eq("id", resume_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume not found.",
        )

    row = resp.data[0]
    if str(row.get("profile_id")) != owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this resume.",
        )

    return row


def _get_owned_analysis_row(
    current_user: AuthenticatedUser, analysis_id: str
) -> Dict[str, Any]:
    owned_profile_id = _get_student_profile_id(current_user)
    if not owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this resume analysis.",
        )

    resp = (
        supabase.table("resume_analyses")
        .select("*")
        .eq("id", analysis_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Resume analysis not found.",
        )

    row = resp.data[0]
    if str(row.get("profile_id")) != owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this resume analysis.",
        )

    return row


def list_my_resumes(current_user: AuthenticatedUser) -> List[ResumeData]:
    """Return all saved resumes belonging to the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return []

        resp = (
            supabase.table("resumes")
            .select("*")
            .eq("profile_id", owned_profile_id)
            .order("updated_at", desc=True)
            .execute()
        )
        return [_to_resume_data(row) for row in (resp.data or [])]
    except Exception as exc:
        _handle_db_error(exc, "load saved resumes")
        return []


def create_my_resume(
    current_user: AuthenticatedUser, payload: ResumeCreate
) -> ResumeData:
    """Create a new resume for the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please save your Student Profile before saving a resume.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        insert_data = {
            "profile_id": owned_profile_id,
            "title": payload.title,
            "template": payload.template,
            "content": payload.content.model_dump(),
            "source_type": "builder",
            "updated_at": now_iso,
        }
        resp = supabase.table("resumes").insert(insert_data).execute()
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Resume could not be saved.",
            )
        return _to_resume_data(resp.data[0])
    except Exception as exc:
        _handle_db_error(exc, "create resume")
        raise


def update_my_resume(
    current_user: AuthenticatedUser, resume_id: str, payload: ResumeUpdate
) -> ResumeData:
    """Update an existing resume owned by the authenticated student."""
    try:
        _get_owned_resume_row(current_user, resume_id)

        update_data: Dict[str, Any] = {
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        if payload.title is not None:
            update_data["title"] = payload.title
        if payload.template is not None:
            update_data["template"] = payload.template
        if payload.content is not None:
            update_data["content"] = payload.content.model_dump()

        resp = (
            supabase.table("resumes")
            .update(update_data)
            .eq("id", resume_id)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Resume could not be updated.",
            )
        return _to_resume_data(resp.data[0])
    except Exception as exc:
        _handle_db_error(exc, "update resume")
        raise


def delete_my_resume(current_user: AuthenticatedUser, resume_id: str) -> str:
    """Delete a resume owned by the authenticated student."""
    try:
        _get_owned_resume_row(current_user, resume_id)
        supabase.table("resumes").delete().eq("id", resume_id).execute()
        return resume_id
    except Exception as exc:
        _handle_db_error(exc, "delete resume")
        raise


def _sanitize_filename(file_name: str) -> str:
    base = file_name.split("/")[-1].split("\\")[-1].strip() or "resume.pdf"
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base)
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:100]


def _upload_pdf_to_private_storage(
    user_id: str, file_name: str, file_bytes: bytes
) -> Tuple[Optional[str], bool]:
    """Store uploaded PDF inside the student's private folder in Supabase Storage."""
    safe_name = _sanitize_filename(file_name)
    storage_path = f"{user_id}/{uuid4().hex}_{safe_name}"
    try:
        supabase.storage.from_(RESUME_STORAGE_BUCKET).upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": "application/pdf", "upsert": "false"},
        )
        return storage_path, True
    except Exception:
        return None, False


def analyze_uploaded_pdf(
    current_user: AuthenticatedUser,
    file_name: str,
    file_bytes: bytes,
    target_role: Optional[str] = None,
    settings: Optional[Settings] = None,
) -> ResumeAnalysisResult:
    """Extract PDF text with PyMuPDF, parse sections, evaluate gaps, and optionally match a role."""
    active_settings = settings or get_settings()

    try:
        raw_text, page_count = extract_text_from_pdf(file_bytes)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    extracted = parse_resume_text(raw_text, page_count)
    missing_sections, unclear_items, suggestions = evaluate_resume_quality(
        extracted, raw_text
    )

    career_match = None
    if target_role and target_role.strip():
        career_match = match_resume_to_role(extracted.skills, target_role.strip())

    storage_path, storage_saved = _upload_pdf_to_private_storage(
        current_user.id, file_name or "resume.pdf", file_bytes
    )

    provider_name = (active_settings.ai_provider or "").strip().lower()
    api_key = (active_settings.ai_api_key or "").strip()
    model_name = (active_settings.ai_model or "gemini-3.5-flash-lite").strip()
    fallback_model = (active_settings.ai_fallback_model or "").strip()

    if provider_name == "gemini" and api_key:
        gemini_provider = get_cached_gemini_provider(
            api_key=api_key,
            model=model_name,
            timeout_ms=active_settings.ai_request_timeout_ms,
            fallback_model=fallback_model or None,
        )
        gemini_analysis = gemini_provider.analyze_resume(
            raw_text=raw_text,
            target_role=target_role,
        )
        ai_status = gemini_analysis.status
        if gemini_analysis.status == "succeeded":
            ai_note = (
                f"Contextual resume intelligence generated by Google Gemini ({gemini_analysis.model})."
            )
        else:
            ai_note = (
                gemini_analysis.error_message
                or "Google Gemini analysis failed. Structural PyMuPDF checks remain available below."
            )
    elif provider_name and provider_name != "gemini":
        gemini_analysis = GeminiAnalysisBlock(
            status="unconfigured",
            provider=provider_name,
            model=model_name,
            error_message=(
                f"AI_PROVIDER is set to '{active_settings.ai_provider}', not 'gemini'. "
                "Set AI_PROVIDER=gemini in backend/.env to enable Google Gemini analysis."
            ),
        )
        ai_status = "unconfigured"
        ai_note = gemini_analysis.error_message or ""
    else:
        gemini_analysis = GeminiAnalysisBlock(
            status="unconfigured",
            provider="gemini",
            model=model_name,
            error_message=(
                "Google Gemini is not configured. Set GEMINI_API_KEY and GEMINI_MODEL in your backend environment variables."
            ),
        )
        ai_status = "unconfigured"
        ai_note = gemini_analysis.error_message or ""

    return ResumeAnalysisResult(
        file_name=_sanitize_filename(file_name or "resume.pdf"),
        storage_path=storage_path,
        storage_saved=storage_saved,
        extracted_data=extracted,
        missing_sections=missing_sections,
        unclear_items=unclear_items,
        suggestions=suggestions,
        career_match=career_match,
        ai_feedback_status=ai_status,
        ai_feedback_note=ai_note,
        gemini_analysis=gemini_analysis,
    )


def list_my_analyses(current_user: AuthenticatedUser) -> List[SavedAnalysisData]:
    """Return all saved resume analyses belonging to the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return []

        resp = (
            supabase.table("resume_analyses")
            .select("*")
            .eq("profile_id", owned_profile_id)
            .order("created_at", desc=True)
            .execute()
        )
        return [_to_analysis_data(row) for row in (resp.data or [])]
    except Exception as exc:
        _handle_db_error(exc, "load saved resume analyses")
        return []


def save_my_analysis(
    current_user: AuthenticatedUser, payload: SaveAnalysisRequest
) -> SavedAnalysisData:
    """Persist a resume analysis result for the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please save your Student Profile before saving a resume analysis.",
            )

        if payload.resume_id:
            _get_owned_resume_row(current_user, payload.resume_id)

        insert_data = {
            "profile_id": owned_profile_id,
            "resume_id": payload.resume_id,
            "file_name": payload.file_name,
            "storage_path": payload.storage_path,
            "extracted_data": payload.extracted_data.model_dump(),
            "missing_sections": payload.missing_sections,
            "unclear_items": payload.unclear_items,
            "suggestions": payload.suggestions,
            "target_role": payload.target_role,
            "career_match": (
                payload.career_match.model_dump() if payload.career_match else None
            ),
            "ai_feedback_status": payload.ai_feedback_status,
        }
        if payload.gemini_analysis is not None:
            insert_data["gemini_analysis"] = payload.gemini_analysis.model_dump()
        try:
            resp = supabase.table("resume_analyses").insert(insert_data).execute()
        except Exception as insert_exc:
            if "gemini_analysis" in str(insert_exc) and "gemini_analysis" in insert_data:
                insert_data.pop("gemini_analysis", None)
                resp = supabase.table("resume_analyses").insert(insert_data).execute()
            else:
                raise
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Resume analysis could not be saved.",
            )
        return _to_analysis_data(resp.data[0])
    except Exception as exc:
        _handle_db_error(exc, "save resume analysis")
        raise


def delete_my_analysis(current_user: AuthenticatedUser, analysis_id: str) -> str:
    """Delete a saved resume analysis owned by the authenticated student."""
    try:
        _get_owned_analysis_row(current_user, analysis_id)
        supabase.table("resume_analyses").delete().eq("id", analysis_id).execute()
        return analysis_id
    except Exception as exc:
        _handle_db_error(exc, "delete resume analysis")
        raise
