"""Authenticated Student Skills API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.skill import (
    SkillCreate,
    SkillDeleteResponse,
    SkillListResponse,
    SkillSingleResponse,
    SkillUpdate,
)
from app.services import skill_service

router = APIRouter(prefix="/api/skills", tags=["Skills"])


@router.get(
    "/me",
    response_model=SkillListResponse,
    summary="List Authenticated Student Skills",
)
def read_my_skills(
    current_user: AuthenticatedUser = Depends(require_student),
) -> SkillListResponse:
    """Return all skills linked to the signed-in student's profile."""
    skills = skill_service.list_my_skills(current_user)
    return SkillListResponse(
        message="Skills retrieved successfully!",
        data=skills,
    )


@router.get(
    "/{profile_id}",
    response_model=SkillListResponse,
    summary="List Skills by Profile ID (Owner Only)",
)
def read_skills_by_profile_id(
    profile_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> SkillListResponse:
    """Return skills for a profile only if owned by the signed-in student."""
    skills = skill_service.list_my_skills(
        current_user, requested_profile_id=str(profile_id)
    )
    return SkillListResponse(
        message="Skills retrieved successfully!",
        data=skills,
    )


@router.post(
    "",
    response_model=SkillSingleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Student Skill",
)
def create_my_skill(
    payload: SkillCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> SkillSingleResponse:
    """Add a new skill to the signed-in student's profile."""
    created = skill_service.create_my_skill(current_user, payload)
    return SkillSingleResponse(
        message="Skill added successfully!",
        data=created,
    )


@router.patch(
    "/{skill_id}",
    response_model=SkillSingleResponse,
    summary="Update Student Skill (Owner Only)",
)
def update_my_skill(
    skill_id: UUID,
    payload: SkillUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> SkillSingleResponse:
    """Update a skill owned by the signed-in student."""
    updated = skill_service.update_my_skill(current_user, str(skill_id), payload)
    return SkillSingleResponse(
        message="Skill updated successfully!",
        data=updated,
    )


@router.delete(
    "/{skill_id}",
    response_model=SkillDeleteResponse,
    summary="Delete Student Skill (Owner Only)",
)
def delete_my_skill(
    skill_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> SkillDeleteResponse:
    """Delete a skill owned by the signed-in student."""
    deleted_id = skill_service.delete_my_skill(current_user, str(skill_id))
    return SkillDeleteResponse(
        message="Skill deleted successfully!",
        deleted_id=deleted_id,
    )
