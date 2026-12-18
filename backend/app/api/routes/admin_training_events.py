"""Authenticated admin-only FastAPI routes for Training & Event Management."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.core.auth import AuthenticatedUser, require_admin
from app.schemas.training_events import (
    AdminRegistrationListResponse,
    AdminRegistrationSingleResponse,
    AttendanceMarkUpdate,
    EventCategory,
    EventStatus,
    RegistrationDecisionUpdate,
    TrainingDashboardResponse,
    TrainingEventCreate,
    TrainingEventListResponse,
    TrainingEventReportResponse,
    TrainingEventSingleResponse,
    TrainingEventStatusUpdate,
    TrainingEventUpdate,
)
from app.services.training_event_service import (
    create_admin_event,
    decide_event_registration,
    export_training_attendance_csv,
    get_admin_training_dashboard,
    list_admin_events,
    list_event_registrations,
    list_training_reports,
    mark_registration_attendance,
    update_admin_event,
    update_admin_event_status,
)

router = APIRouter(
    prefix="/api/admin/training-events",
    tags=["Admin Training & Events"],
)


@router.get("/dashboard", response_model=TrainingDashboardResponse)
def training_dashboard(
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> TrainingDashboardResponse:
    """Return real summary metrics across training events, registrations, and attendance."""
    data = get_admin_training_dashboard()
    return TrainingDashboardResponse(
        message="Training dashboard summary fetched successfully",
        data=data,
    )


@router.get("", response_model=TrainingEventListResponse)
def get_events(
    status_filter: Optional[EventStatus] = Query(default=None, alias="status"),
    category: Optional[EventCategory] = Query(default=None),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> TrainingEventListResponse:
    """List all campus training events with registration and attendance counts."""
    data = list_admin_events(status_filter=status_filter, category=category)
    return TrainingEventListResponse(
        message="Training events fetched successfully",
        data=data,
    )


@router.post(
    "",
    response_model=TrainingEventSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_event(
    payload: TrainingEventCreate,
    admin_user: AuthenticatedUser = Depends(require_admin),
) -> TrainingEventSingleResponse:
    """Create a training event and notify eligible students immediately if Published."""
    data = create_admin_event(payload, admin_user)
    return TrainingEventSingleResponse(
        message="Training event created successfully",
        data=data,
    )


@router.patch("/{event_id}", response_model=TrainingEventSingleResponse)
def edit_event(
    event_id: UUID,
    payload: TrainingEventUpdate,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> TrainingEventSingleResponse:
    """Edit a training event's details, audience, or capacity."""
    data = update_admin_event(str(event_id), payload)
    return TrainingEventSingleResponse(
        message="Training event updated successfully",
        data=data,
    )


@router.patch("/{event_id}/status", response_model=TrainingEventSingleResponse)
def change_event_status(
    event_id: UUID,
    payload: TrainingEventStatusUpdate,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> TrainingEventSingleResponse:
    """Publish, complete, cancel, or draft a training event."""
    data = update_admin_event_status(str(event_id), payload)
    return TrainingEventSingleResponse(
        message="Training event status updated successfully",
        data=data,
    )


@router.get("/{event_id}/registrations", response_model=AdminRegistrationListResponse)
def get_event_registrations(
    event_id: UUID,
    search: Optional[str] = Query(default=None, max_length=100),
    registration_status: Optional[str] = Query(default=None),
    attendance_status: Optional[str] = Query(default=None),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminRegistrationListResponse:
    """List student registrations and attendance records for one event."""
    data = list_event_registrations(
        str(event_id),
        search=search,
        registration_status=registration_status,
        attendance_status=attendance_status,
    )
    return AdminRegistrationListResponse(
        message="Event registrations fetched successfully",
        data=data,
    )


@router.patch(
    "/registrations/{registration_id}/decision",
    response_model=AdminRegistrationSingleResponse,
)
def update_registration_decision(
    registration_id: UUID,
    payload: RegistrationDecisionUpdate,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminRegistrationSingleResponse:
    """Approve or reject a student's event registration and send an in-app notification."""
    data = decide_event_registration(str(registration_id), payload)
    return AdminRegistrationSingleResponse(
        message="Registration decision recorded successfully",
        data=data,
    )


@router.patch(
    "/registrations/{registration_id}/attendance",
    response_model=AdminRegistrationSingleResponse,
)
def update_registration_attendance(
    registration_id: UUID,
    payload: AttendanceMarkUpdate,
    admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminRegistrationSingleResponse:
    """Mark a confirmed participant as Present or Absent with timestamp."""
    data = mark_registration_attendance(str(registration_id), payload, admin_user)
    return AdminRegistrationSingleResponse(
        message="Attendance recorded successfully",
        data=data,
    )


@router.get("/reports/summary", response_model=TrainingEventReportResponse)
def training_reports_summary(
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> TrainingEventReportResponse:
    """Return event-wise registration counts and attendance percentages."""
    data = list_training_reports()
    return TrainingEventReportResponse(
        message="Training attendance report fetched successfully",
        data=data,
    )


@router.get("/reports/export")
def export_training_report_csv(
    event_id: Optional[UUID] = Query(default=None),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> Response:
    """Export training summary or single-event attendance sheet as CSV."""
    csv_text = export_training_attendance_csv(str(event_id) if event_id else None)
    filename = (
        f"event_attendance_{event_id}.csv"
        if event_id
        else "training_events_attendance_summary.csv"
    )
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )
