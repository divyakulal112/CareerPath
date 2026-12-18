"""Authenticated student-only FastAPI routes for Campus Placement Opportunities."""

from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.student_placements import (
    StudentPlacementApplicationListResponse,
    StudentPlacementApplicationSingleResponse,
    StudentPlacementDriveListResponse,
    StudentPlacementDriveSingleResponse,
)
from app.services.student_placement_service import (
    apply_to_placement_drive,
    get_student_placement_drive_detail,
    list_my_placement_applications,
    list_student_open_drives,
)

router = APIRouter(prefix="/api/placements", tags=["Student Placements"])


@router.get("/drives", response_model=StudentPlacementDriveListResponse)
def get_open_placement_drives(
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentPlacementDriveListResponse:
    """List open campus placement drives with real eligibility for the logged-in student."""
    data = list_student_open_drives(current_user)
    return StudentPlacementDriveListResponse(
        message="Open placement drives fetched successfully",
        data=data,
    )


@router.get("/drives/{drive_id}", response_model=StudentPlacementDriveSingleResponse)
def get_placement_drive_detail(
    drive_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentPlacementDriveSingleResponse:
    """Return details for a specific placement drive (supports notification deep-links)."""
    data = get_student_placement_drive_detail(current_user, str(drive_id))
    return StudentPlacementDriveSingleResponse(
        message="Placement drive fetched successfully",
        data=data,
    )


@router.post(
    "/drives/{drive_id}/apply",
    response_model=StudentPlacementApplicationSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_placement_drive_application(
    drive_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentPlacementApplicationSingleResponse:
    """Apply to an open campus placement drive after verifying student eligibility."""
    data = apply_to_placement_drive(current_user, str(drive_id))
    return StudentPlacementApplicationSingleResponse(
        message="Application submitted successfully",
        data=data,
    )


@router.get(
    "/applications/me",
    response_model=StudentPlacementApplicationListResponse,
)
def get_my_placement_applications(
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentPlacementApplicationListResponse:
    """Return only the authenticated student's own campus placement applications."""
    data = list_my_placement_applications(current_user)
    return StudentPlacementApplicationListResponse(
        message="Placement applications fetched successfully",
        data=data,
    )
