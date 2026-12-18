"""Authenticated admin-only FastAPI routes for Placement Management."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, require_admin
from app.schemas.admin_placements import (
    CompanyCreate,
    CompanyListResponse,
    CompanySingleResponse,
    CompanyUpdate,
    DriveApplicationCreate,
    DriveApplicationListResponse,
    DriveApplicationSingleResponse,
    DriveApplicationStatusUpdate,
    DriveEligibilityListResponse,
    DriveStatus,
    PlacementDriveCreate,
    PlacementDriveListResponse,
    PlacementDriveSingleResponse,
    PlacementDriveStatusUpdate,
    PlacementDriveUpdate,
    PlacementSummaryResponse,
)
from app.services.admin_placement_service import (
    create_company,
    create_drive,
    create_drive_application,
    get_placement_management_summary,
    list_companies,
    list_drive_applications,
    list_drive_eligibility,
    list_drives,
    update_company,
    update_drive,
    update_drive_application_status,
    update_drive_status,
)

router = APIRouter(
    prefix="/api/admin/placement-management",
    tags=["Admin Placement Management"],
)


@router.get("/summary", response_model=PlacementSummaryResponse)
def placement_summary(
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> PlacementSummaryResponse:
    """Return real placement management summary counts."""
    data = get_placement_management_summary()
    return PlacementSummaryResponse(
        message="Placement summary fetched successfully",
        data=data,
    )


@router.get("/companies", response_model=CompanyListResponse)
def get_companies(
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> CompanyListResponse:
    """List all placement companies with their real drive and selection history."""
    data = list_companies()
    return CompanyListResponse(
        message="Companies fetched successfully",
        data=data,
    )


@router.post(
    "/companies",
    response_model=CompanySingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_company(
    payload: CompanyCreate,
    admin_user: AuthenticatedUser = Depends(require_admin),
) -> CompanySingleResponse:
    """Create a new placement company."""
    data = create_company(payload, admin_user)
    return CompanySingleResponse(
        message="Company created successfully",
        data=data,
    )


@router.patch("/companies/{company_id}", response_model=CompanySingleResponse)
def edit_company(
    company_id: UUID,
    payload: CompanyUpdate,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> CompanySingleResponse:
    """Update an existing placement company."""
    data = update_company(str(company_id), payload)
    return CompanySingleResponse(
        message="Company updated successfully",
        data=data,
    )


@router.get("/drives", response_model=PlacementDriveListResponse)
def get_drives(
    status_filter: Optional[DriveStatus] = Query(default=None, alias="status"),
    company_id: Optional[UUID] = Query(default=None),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> PlacementDriveListResponse:
    """List placement drives optionally filtered by status or company."""
    data = list_drives(
        status_filter=status_filter,
        company_id=str(company_id) if company_id else None,
    )
    return PlacementDriveListResponse(
        message="Placement drives fetched successfully",
        data=data,
    )


@router.post(
    "/drives",
    response_model=PlacementDriveSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_drive(
    payload: PlacementDriveCreate,
    admin_user: AuthenticatedUser = Depends(require_admin),
) -> PlacementDriveSingleResponse:
    """Create a new placement drive."""
    data = create_drive(payload, admin_user)
    return PlacementDriveSingleResponse(
        message="Placement drive created successfully",
        data=data,
    )


@router.patch("/drives/{drive_id}", response_model=PlacementDriveSingleResponse)
def edit_drive(
    drive_id: UUID,
    payload: PlacementDriveUpdate,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> PlacementDriveSingleResponse:
    """Edit details and eligibility criteria of an existing placement drive."""
    data = update_drive(str(drive_id), payload)
    return PlacementDriveSingleResponse(
        message="Placement drive updated successfully",
        data=data,
    )


@router.patch(
    "/drives/{drive_id}/status",
    response_model=PlacementDriveSingleResponse,
)
def change_drive_status(
    drive_id: UUID,
    payload: PlacementDriveStatusUpdate,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> PlacementDriveSingleResponse:
    """Open, close, or cancel a placement drive."""
    data = update_drive_status(str(drive_id), payload)
    return PlacementDriveSingleResponse(
        message="Placement drive status updated successfully",
        data=data,
    )


@router.get(
    "/drives/{drive_id}/applications",
    response_model=DriveApplicationListResponse,
)
def get_drive_applications(
    drive_id: UUID,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> DriveApplicationListResponse:
    """List students who applied to a placement drive with eligibility and status history."""
    data = list_drive_applications(str(drive_id))
    return DriveApplicationListResponse(
        message="Drive applications fetched successfully",
        data=data,
    )


@router.post(
    "/drives/{drive_id}/applications",
    response_model=DriveApplicationSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_drive_application(
    drive_id: UUID,
    payload: DriveApplicationCreate,
    admin_user: AuthenticatedUser = Depends(require_admin),
) -> DriveApplicationSingleResponse:
    """Record a student application for a placement drive with initial status history."""
    data = create_drive_application(str(drive_id), payload, admin_user)
    return DriveApplicationSingleResponse(
        message="Drive application recorded successfully",
        data=data,
    )


@router.patch(
    "/applications/{application_id}/status",
    response_model=DriveApplicationSingleResponse,
)
def change_application_status(
    application_id: UUID,
    payload: DriveApplicationStatusUpdate,
    admin_user: AuthenticatedUser = Depends(require_admin),
) -> DriveApplicationSingleResponse:
    """Update a student's placement drive application status and log traceable history."""
    data = update_drive_application_status(str(application_id), payload, admin_user)
    return DriveApplicationSingleResponse(
        message="Application status updated successfully",
        data=data,
    )


@router.get(
    "/drives/{drive_id}/eligibility",
    response_model=DriveEligibilityListResponse,
)
def get_drive_eligibility(
    drive_id: UUID,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> DriveEligibilityListResponse:
    """Evaluate all students against a placement drive's real eligibility criteria."""
    data = list_drive_eligibility(str(drive_id))
    return DriveEligibilityListResponse(
        message="Student eligibility evaluated successfully",
        data=data,
    )
