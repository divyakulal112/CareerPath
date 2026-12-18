"""Authenticated student-only FastAPI routes for Training & Events."""

from uuid import UUID

from fastapi import APIRouter, Depends, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.training_events import (
    StudentRegistrationListResponse,
    StudentRegistrationSingleResponse,
    StudentTrainingEventListResponse,
    StudentTrainingEventSingleResponse,
)
from app.services.training_event_service import (
    cancel_my_training_registration,
    get_student_event_detail,
    list_my_training_registrations,
    list_student_published_events,
    register_for_training_event,
)

router = APIRouter(prefix="/api/training-events", tags=["Student Training & Events"])


@router.get("", response_model=StudentTrainingEventListResponse)
def get_published_events(
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentTrainingEventListResponse:
    """List published campus training events with real eligibility and capacity info."""
    data = list_student_published_events(current_user)
    return StudentTrainingEventListResponse(
        message="Published training events fetched successfully",
        data=data,
    )


@router.get("/registrations/me", response_model=StudentRegistrationListResponse)
def get_my_registrations(
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentRegistrationListResponse:
    """Return only the authenticated student's own training event registrations and attendance."""
    data = list_my_training_registrations(current_user)
    return StudentRegistrationListResponse(
        message="Training registrations fetched successfully",
        data=data,
    )


@router.get("/{event_id}", response_model=StudentTrainingEventSingleResponse)
def get_event_detail(
    event_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentTrainingEventSingleResponse:
    """Return details for a specific non-draft training event (supports notification deep-links)."""
    data = get_student_event_detail(current_user, str(event_id))
    return StudentTrainingEventSingleResponse(
        message="Training event fetched successfully",
        data=data,
    )


@router.post(
    "/{event_id}/register",
    response_model=StudentRegistrationSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_event(
    event_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentRegistrationSingleResponse:
    """Register the authenticated student for an eligible published training event."""
    data = register_for_training_event(current_user, str(event_id))
    return StudentRegistrationSingleResponse(
        message="Registered for training event successfully",
        data=data,
    )


@router.patch(
    "/{event_id}/cancel",
    response_model=StudentRegistrationSingleResponse,
)
def cancel_registration(
    event_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> StudentRegistrationSingleResponse:
    """Cancel the authenticated student's registration for a training event."""
    data = cancel_my_training_registration(current_user, str(event_id))
    return StudentRegistrationSingleResponse(
        message="Training registration cancelled successfully",
        data=data,
    )
