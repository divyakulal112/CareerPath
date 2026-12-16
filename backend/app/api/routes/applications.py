"""Authenticated FastAPI routes for Student Application Tracker CRUD."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.applications import (
    ApplicationCreate,
    ApplicationDeleteResponse,
    ApplicationListResponse,
    ApplicationSingleResponse,
    ApplicationStatus,
    ApplicationUpdate,
)
from app.services.application_service import (
    create_my_application,
    delete_my_application,
    list_my_applications,
    update_my_application,
)

router = APIRouter(prefix="/api/applications", tags=["Applications"])


@router.get("/me", response_model=ApplicationListResponse)
def get_my_applications(
    status_filter: Optional[ApplicationStatus] = Query(
        default=None,
        alias="status",
        description="Optional application status filter.",
    ),
    current_user: AuthenticatedUser = Depends(require_student),
) -> ApplicationListResponse:
    """List all applications belonging to the authenticated student."""
    applications = list_my_applications(current_user, status_filter=status_filter)
    return ApplicationListResponse(
        message="Applications fetched successfully",
        data=applications,
    )


@router.post(
    "",
    response_model=ApplicationSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_application(
    payload: ApplicationCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ApplicationSingleResponse:
    """Save an external opportunity or manually add a student application."""
    created = create_my_application(current_user, payload)
    return ApplicationSingleResponse(
        message="Application saved successfully",
        data=created,
    )


@router.patch("/{application_id}", response_model=ApplicationSingleResponse)
def update_application(
    application_id: UUID,
    payload: ApplicationUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ApplicationSingleResponse:
    """Update status, dates, notes, or permitted fields of an owned application."""
    updated = update_my_application(current_user, str(application_id), payload)
    return ApplicationSingleResponse(
        message="Application updated successfully",
        data=updated,
    )


@router.delete("/{application_id}", response_model=ApplicationDeleteResponse)
def delete_application(
    application_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ApplicationDeleteResponse:
    """Delete an application owned by the authenticated student."""
    deleted_id = delete_my_application(current_user, str(application_id))
    return ApplicationDeleteResponse(
        message="Application deleted successfully",
        deleted_id=deleted_id,
    )
