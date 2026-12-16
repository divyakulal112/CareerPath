"""Authenticated Student Profile API endpoints."""

from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.profile import (
    StudentProfileCreate,
    StudentProfileDeleteResponse,
    StudentProfileResponse,
    StudentProfileUpdate,
)
from app.services import profile_service

router = APIRouter(prefix="/api/profiles", tags=["Profiles"])


@router.get(
    "/me",
    response_model=StudentProfileResponse,
    summary="Get Authenticated Student Profile",
)
def read_my_profile(
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentProfileResponse:
    """Return the signed-in student's profile, or null if none exists yet."""
    profile = profile_service.get_my_profile(current_user)
    if profile is None:
        return StudentProfileResponse(
            message="No profile created yet.",
            data=None,
        )
    return StudentProfileResponse(
        message="Profile retrieved successfully!",
        data=profile,
    )


@router.post(
    "",
    response_model=StudentProfileResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Authenticated Student Profile",
)
def create_my_profile(
    payload: StudentProfileCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentProfileResponse:
    """Create a new student profile owned by the authenticated user."""
    created = profile_service.create_my_profile(current_user, payload)
    return StudentProfileResponse(
        message="Student profile saved successfully!",
        data=created,
    )


@router.patch(
    "/me",
    response_model=StudentProfileResponse,
    summary="Update Authenticated Student Profile",
)
def update_my_profile(
    payload: StudentProfileUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentProfileResponse:
    """Update the signed-in student's own profile."""
    updated = profile_service.update_my_profile(current_user, payload)
    return StudentProfileResponse(
        message="Profile updated successfully!",
        data=updated,
    )


@router.get(
    "/{profile_id}",
    response_model=StudentProfileResponse,
    summary="Get Student Profile by ID (Owner Only)",
)
def read_profile_by_id(
    profile_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentProfileResponse:
    """Retrieve a specific profile only if owned by the authenticated student."""
    profile = profile_service.get_profile_by_id(current_user, str(profile_id))
    return StudentProfileResponse(
        message="Profile retrieved successfully!",
        data=profile,
    )


@router.patch(
    "/{profile_id}",
    response_model=StudentProfileResponse,
    summary="Update Student Profile by ID (Owner Only)",
)
def update_profile_by_id(
    profile_id: UUID,
    payload: StudentProfileUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentProfileResponse:
    """Update a specific profile only if owned by the authenticated student."""
    updated = profile_service.update_my_profile(
        current_user, payload, profile_id=str(profile_id)
    )
    return StudentProfileResponse(
        message="Profile updated successfully!",
        data=updated,
    )


@router.delete(
    "/{profile_id}",
    response_model=StudentProfileDeleteResponse,
    summary="Delete Student Profile by ID (Owner Only)",
)
def delete_profile_by_id(
    profile_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentProfileDeleteResponse:
    """Delete a specific profile only if owned by the authenticated student."""
    deleted_id = profile_service.delete_profile_by_id(
        current_user, str(profile_id)
    )
    return StudentProfileDeleteResponse(
        message="Student profile deleted successfully!",
        deleted_id=deleted_id,
    )
