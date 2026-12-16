"""Business logic for authenticated Student Skills CRUD operations."""

from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.skill import SkillCreate, SkillData, SkillUpdate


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


def _to_skill_data(row: Dict[str, Any]) -> SkillData:
    return SkillData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        skill_name=row.get("skill_name") or "",
        category=row.get("category") or "Technical",
        proficiency=row.get("proficiency") or "Beginner",
        description=row.get("description"),
        created_at=row.get("created_at"),
    )


def _get_owned_skill_row(
    current_user: AuthenticatedUser, skill_id: str
) -> Dict[str, Any]:
    """Fetch a skill by ID and verify it belongs to the authenticated student's profile."""
    profile_id = _get_student_profile_id(current_user)
    if not profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this skill.",
        )

    resp = (
        supabase.table("student_skills")
        .select("*")
        .eq("id", skill_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Skill not found.",
        )

    row = resp.data[0]
    if str(row.get("profile_id")) != profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to modify this skill.",
        )

    return row


def list_my_skills(
    current_user: AuthenticatedUser, requested_profile_id: Optional[str] = None
) -> List[SkillData]:
    """Return all skills owned by the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not verify student profile.",
        )

    if requested_profile_id is not None:
        if not owned_profile_id or requested_profile_id != owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorized to access skills for this profile.",
            )

    if not owned_profile_id:
        return []

    try:
        response = (
            supabase.table("student_skills")
            .select("*")
            .eq("profile_id", owned_profile_id)
            .order("created_at", desc=True)
            .execute()
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not retrieve student skills.",
        )

    return [_to_skill_data(row) for row in (response.data or [])]


def create_my_skill(
    current_user: AuthenticatedUser, payload: SkillCreate
) -> SkillData:
    """Create a skill linked strictly to the authenticated student's profile."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please create your Student Profile first before adding skills.",
            )

        existing_resp = (
            supabase.table("student_skills")
            .select("id, skill_name")
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        duplicate = any(
            isinstance(row.get("skill_name"), str)
            and row["skill_name"].strip().lower() == payload.skill_name.lower()
            for row in (existing_resp.data or [])
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This skill is already in your inventory.",
            )

        insert_payload = {
            "profile_id": owned_profile_id,
            "skill_name": payload.skill_name,
            "category": payload.category,
            "proficiency": payload.proficiency,
            "description": payload.description,
        }

        response = (
            supabase.table("student_skills").insert(insert_payload).execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Skill creation did not return a record.",
            )

        return _to_skill_data(response.data[0])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not save student skill.",
        )


def update_my_skill(
    current_user: AuthenticatedUser, skill_id: str, payload: SkillUpdate
) -> SkillData:
    """Update an existing skill owned by the authenticated student."""
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided for update.",
        )

    try:
        existing = _get_owned_skill_row(current_user, skill_id)
        owned_profile_id = str(existing["profile_id"])

        if "skill_name" in updates and updates["skill_name"]:
            existing_resp = (
                supabase.table("student_skills")
                .select("id, skill_name")
                .eq("profile_id", owned_profile_id)
                .execute()
            )
            duplicate = any(
                str(row.get("id")) != skill_id
                and isinstance(row.get("skill_name"), str)
                and row["skill_name"].strip().lower() == updates["skill_name"].lower()
                for row in (existing_resp.data or [])
            )
            if duplicate:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another skill with this name already exists.",
                )

        response = (
            supabase.table("student_skills")
            .update(updates)
            .eq("id", skill_id)
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Skill not found.",
            )

        return _to_skill_data(response.data[0])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not update skill.",
        )


def delete_my_skill(current_user: AuthenticatedUser, skill_id: str) -> str:
    """Delete a skill only if owned by the authenticated student."""
    try:
        existing = _get_owned_skill_row(current_user, skill_id)
        owned_profile_id = str(existing["profile_id"])

        response = (
            supabase.table("student_skills")
            .delete()
            .eq("id", skill_id)
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Skill not found.",
            )

        return skill_id
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not delete skill.",
        )
