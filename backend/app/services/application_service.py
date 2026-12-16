"""Business logic for authenticated Student Application Tracker CRUD operations."""

from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.applications import (
    ApplicationCreate,
    ApplicationData,
    ApplicationStatus,
    ApplicationUpdate,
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
                "Application Tracker table (public.student_applications) is not set up yet. "
                "Please apply the student_applications SQL migration in the Supabase SQL Editor."
            ),
        ) from exc
    if "23505" in message or "duplicate key" in message.lower():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This opportunity is already saved in your Application Tracker.",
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


def _serialize_date(value: Optional[date]) -> Optional[str]:
    if value is None:
        return None
    return value.isoformat()


def _to_application_data(row: Dict[str, Any]) -> ApplicationData:
    raw_skills = row.get("skills")
    skills = (
        [str(s).strip() for s in raw_skills if isinstance(s, str) and s.strip()]
        if isinstance(raw_skills, list)
        else []
    )
    return ApplicationData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        external_opportunity_id=row.get("external_opportunity_id"),
        source=row.get("source") or "Manual",
        source_url=row.get("source_url"),
        title=row.get("title") or "",
        company=row.get("company"),
        location=row.get("location"),
        opportunity_type=row.get("opportunity_type"),
        work_mode=row.get("work_mode"),
        skills=skills,
        status=row.get("status") or "Saved",
        applied_date=row.get("applied_date"),
        deadline_date=row.get("deadline_date"),
        notes=row.get("notes"),
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def _get_owned_application_row(
    current_user: AuthenticatedUser, application_id: str
) -> Dict[str, Any]:
    """Verify record exists AND belongs to the authenticated student; return 404 otherwise."""
    owned_profile_id = _get_student_profile_id(current_user)
    if not owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found.",
        )

    resp = (
        supabase.table("student_applications")
        .select("*")
        .eq("id", application_id)
        .eq("profile_id", owned_profile_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found.",
        )

    return resp.data[0]


def list_my_applications(
    current_user: AuthenticatedUser,
    status_filter: Optional[ApplicationStatus] = None,
) -> List[ApplicationData]:
    """Return all applications belonging to the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return []

        query = (
            supabase.table("student_applications")
            .select("*")
            .eq("profile_id", owned_profile_id)
        )
        if status_filter is not None:
            query = query.eq("status", status_filter)

        resp = query.order("updated_at", desc=True).execute()
        return [_to_application_data(row) for row in (resp.data or [])]
    except Exception as exc:
        _handle_db_error(exc, "load applications")
        return []


def create_my_application(
    current_user: AuthenticatedUser, payload: ApplicationCreate
) -> ApplicationData:
    """Save an external opportunity or create a manual application for the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please complete and save your Student Profile before tracking applications.",
            )

        # Prevent duplicate saves of the same external opportunity for the same student
        if payload.external_opportunity_id:
            dup_resp = (
                supabase.table("student_applications")
                .select("id")
                .eq("profile_id", owned_profile_id)
                .eq("source", payload.source)
                .eq("external_opportunity_id", payload.external_opportunity_id)
                .limit(1)
                .execute()
            )
            if dup_resp.data:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This opportunity is already saved in your Application Tracker.",
                )

        now_iso = datetime.now(timezone.utc).isoformat()
        insert_data = {
            "profile_id": owned_profile_id,
            "external_opportunity_id": payload.external_opportunity_id,
            "source": payload.source,
            "source_url": payload.source_url,
            "title": payload.title,
            "company": payload.company,
            "location": payload.location,
            "opportunity_type": payload.opportunity_type,
            "work_mode": payload.work_mode,
            "skills": payload.skills,
            "status": payload.status,
            "applied_date": _serialize_date(payload.applied_date),
            "deadline_date": _serialize_date(payload.deadline_date),
            "notes": payload.notes,
            "updated_at": now_iso,
        }

        resp = supabase.table("student_applications").insert(insert_data).execute()
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Application could not be saved.",
            )
        return _to_application_data(resp.data[0])
    except Exception as exc:
        _handle_db_error(exc, "create application")
        raise


def update_my_application(
    current_user: AuthenticatedUser,
    application_id: str,
    payload: ApplicationUpdate,
) -> ApplicationData:
    """Update permitted fields on an application owned by the authenticated student."""
    try:
        owned_row = _get_owned_application_row(current_user, application_id)
        owned_profile_id = str(owned_row["profile_id"])

        provided_fields = payload.model_fields_set
        update_data: Dict[str, Any] = {
            "updated_at": datetime.now(timezone.utc).isoformat()
        }

        for field_name in (
            "source",
            "source_url",
            "title",
            "company",
            "location",
            "opportunity_type",
            "work_mode",
            "skills",
            "status",
            "notes",
        ):
            if field_name in provided_fields:
                update_data[field_name] = getattr(payload, field_name)

        if "applied_date" in provided_fields:
            update_data["applied_date"] = _serialize_date(payload.applied_date)
        if "deadline_date" in provided_fields:
            update_data["deadline_date"] = _serialize_date(payload.deadline_date)

        resp = (
            supabase.table("student_applications")
            .update(update_data)
            .eq("id", application_id)
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Application not found.",
            )
        return _to_application_data(resp.data[0])
    except Exception as exc:
        _handle_db_error(exc, "update application")
        raise


def delete_my_application(
    current_user: AuthenticatedUser, application_id: str
) -> str:
    """Delete an application owned by the authenticated student."""
    try:
        owned_row = _get_owned_application_row(current_user, application_id)
        owned_profile_id = str(owned_row["profile_id"])

        supabase.table("student_applications").delete().eq(
            "id", application_id
        ).eq("profile_id", owned_profile_id).execute()
        return application_id
    except Exception as exc:
        _handle_db_error(exc, "delete application")
        raise
