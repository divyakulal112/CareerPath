"""Business logic for authenticated Student Profile CRUD operations."""

from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.profile import (
    StudentProfileCreate,
    StudentProfileData,
    StudentProfileUpdate,
)


def _fetch_technical_skills(profile_id: str) -> List[str]:
    """Load Technical skill names linked to a student profile."""
    try:
        skills_resp = (
            supabase.table("student_skills")
            .select("skill_name")
            .eq("profile_id", profile_id)
            .eq("category", "Technical")
            .execute()
        )
        return [
            row["skill_name"]
            for row in (skills_resp.data or [])
            if isinstance(row.get("skill_name"), str) and row["skill_name"].strip()
        ]
    except Exception:
        return []


def _sync_technical_skills(profile_id: str, desired_skills: List[str]) -> List[str]:
    """Synchronize Technical skills in student_skills for the owned profile."""
    existing_resp = (
        supabase.table("student_skills")
        .select("id, skill_name")
        .eq("profile_id", profile_id)
        .eq("category", "Technical")
        .execute()
    )
    existing_rows = existing_resp.data or []
    desired_by_lower = {skill.lower(): skill for skill in desired_skills}
    existing_by_lower = {
        row["skill_name"].strip().lower(): row
        for row in existing_rows
        if isinstance(row.get("skill_name"), str)
    }

    ids_to_delete = [
        row["id"]
        for key, row in existing_by_lower.items()
        if key not in desired_by_lower
    ]
    if ids_to_delete:
        supabase.table("student_skills").delete().in_("id", ids_to_delete).execute()

    rows_to_insert = [
        {
            "profile_id": profile_id,
            "skill_name": skill_name,
            "category": "Technical",
            "proficiency": "Intermediate",
        }
        for key, skill_name in desired_by_lower.items()
        if key not in existing_by_lower
    ]
    if rows_to_insert:
        supabase.table("student_skills").insert(rows_to_insert).execute()

    return desired_skills


def _to_profile_data(
    row: Dict[str, Any], technical_skills: Optional[List[str]] = None
) -> StudentProfileData:
    skills = (
        technical_skills
        if technical_skills is not None
        else _fetch_technical_skills(str(row["id"]))
    )
    return StudentProfileData(
        id=str(row["id"]),
        user_id=str(row["user_id"]),
        full_name=row.get("full_name") or "",
        course=row.get("course"),
        specialization=row.get("specialization"),
        graduation_year=row.get("graduation_year"),
        target_role=row.get("target_role"),
        interests=row.get("interests") or [],
        technical_skills=skills,
        created_at=row.get("created_at"),
    )


def _get_owned_profile_row(
    current_user: AuthenticatedUser, profile_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    if profile_id is not None:
        resp = (
            supabase.table("student_profiles")
            .select("*")
            .eq("id", profile_id)
            .limit(1)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )
        row = resp.data[0]
        if str(row.get("user_id")) != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to access this profile.",
            )
        return row

    resp = (
        supabase.table("student_profiles")
        .select("*")
        .eq("user_id", current_user.id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    return resp.data[0] if resp.data else None


def get_my_profile(current_user: AuthenticatedUser) -> Optional[StudentProfileData]:
    """Retrieve the authenticated student's own profile, or None if not created yet."""
    try:
        row = _get_owned_profile_row(current_user)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not retrieve student profile.",
        )

    if not row:
        return None

    return _to_profile_data(row)


def get_profile_by_id(
    current_user: AuthenticatedUser, profile_id: str
) -> StudentProfileData:
    """Retrieve a specific profile only if owned by the authenticated student."""
    try:
        row = _get_owned_profile_row(current_user, profile_id=profile_id)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not retrieve student profile.",
        )

    return _to_profile_data(row)


def create_my_profile(
    current_user: AuthenticatedUser, payload: StudentProfileCreate
) -> StudentProfileData:
    """Create a profile owned strictly by the authenticated student."""
    try:
        existing = _get_owned_profile_row(current_user)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Student profile already exists. Use update instead.",
            )

        insert_payload = {
            "user_id": current_user.id,
            "full_name": (
                payload.full_name
                or current_user.full_name
                or "CareerMind Student"
            ),
            "course": payload.course,
            "specialization": payload.specialization,
            "graduation_year": payload.graduation_year,
            "target_role": payload.target_role,
            "interests": payload.interests,
        }

        response = (
            supabase.table("student_profiles").insert(insert_payload).execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Profile creation did not return a record.",
            )

        created_row = response.data[0]
        synced_skills: Optional[List[str]] = None
        if payload.technical_skills is not None:
            synced_skills = _sync_technical_skills(
                str(created_row["id"]), payload.technical_skills
            )

        return _to_profile_data(created_row, technical_skills=synced_skills)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not save student profile.",
        )


def update_my_profile(
    current_user: AuthenticatedUser,
    payload: StudentProfileUpdate,
    profile_id: Optional[str] = None,
) -> StudentProfileData:
    """Update the authenticated student's own profile."""
    updates = payload.model_dump(exclude_unset=True, exclude={"technical_skills"})
    has_skills_update = payload.technical_skills is not None

    if not updates and not has_skills_update:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided for update.",
        )

    try:
        existing = _get_owned_profile_row(current_user, profile_id=profile_id)
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )

        target_id = str(existing["id"])
        updated_row = existing

        if updates:
            response = (
                supabase.table("student_profiles")
                .update(updates)
                .eq("id", target_id)
                .eq("user_id", current_user.id)
                .execute()
            )
            if not response.data:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Student profile not found.",
                )
            updated_row = response.data[0]

        synced_skills: Optional[List[str]] = None
        if has_skills_update:
            synced_skills = _sync_technical_skills(
                target_id, payload.technical_skills or []
            )

        return _to_profile_data(updated_row, technical_skills=synced_skills)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not update student profile.",
        )


def delete_profile_by_id(
    current_user: AuthenticatedUser, profile_id: str
) -> str:
    """Delete a student profile only if owned by the authenticated student."""
    try:
        existing = _get_owned_profile_row(current_user, profile_id=profile_id)
        target_id = str(existing["id"])

        response = (
            supabase.table("student_profiles")
            .delete()
            .eq("id", target_id)
            .eq("user_id", current_user.id)
            .select("id")
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )
        return target_id
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not delete student profile.",
        )
