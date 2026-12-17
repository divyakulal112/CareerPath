"""Authenticated read-only FastAPI routes for the College Administrator Portal."""

from typing import Literal, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response

from app.core.auth import AuthenticatedUser, require_admin
from app.schemas.admin import (
    AdminOverviewResponse,
    AdminPlacementsResponse,
    AdminStudentDetailResponse,
    AdminStudentListResponse,
    ReadinessFilter,
)
from app.services.admin_service import (
    get_admin_overview,
    get_admin_placements,
    get_admin_student_detail,
    get_admin_student_resume_pdf,
    get_admin_student_resume_pdf_meta,
    list_admin_students,
    render_admin_student_resume_page_png,
)

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/overview", response_model=AdminOverviewResponse)
def admin_overview(
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminOverviewResponse:
    """Return institution-wide read-only metrics aggregated from shared student tables."""
    data = get_admin_overview()
    return AdminOverviewResponse(
        message="Admin overview fetched successfully",
        data=data,
    )


@router.get("/students", response_model=AdminStudentListResponse)
def admin_students_directory(
    search: Optional[str] = Query(default=None, max_length=100),
    course: Optional[str] = Query(default=None, max_length=120),
    graduation_year: Optional[int] = Query(default=None, ge=1980, le=2040),
    readiness: ReadinessFilter = Query(default="all"),
    page: int = Query(default=1, ge=1, le=1000),
    page_size: int = Query(default=20, ge=1, le=50),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminStudentListResponse:
    """Return a filtered, paginated directory of student readiness summaries."""
    data = list_admin_students(
        search=search,
        course=course,
        graduation_year=graduation_year,
        readiness=readiness,
        page=page,
        page_size=page_size,
    )
    return AdminStudentListResponse(
        message="Students directory fetched successfully",
        data=data,
    )


@router.get("/students/{profile_id}", response_model=AdminStudentDetailResponse)
def admin_student_detail(
    profile_id: UUID,
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminStudentDetailResponse:
    """Return authorized read-only readiness details for one student profile."""
    data = get_admin_student_detail(str(profile_id))
    return AdminStudentDetailResponse(
        message="Student details fetched successfully",
        data=data,
    )


@router.get("/students/{profile_id}/resumes/{record_id}/pdf")
def admin_student_resume_pdf(
    profile_id: UUID,
    record_id: UUID,
    record_kind: Literal["resume", "uploaded_pdf"] = Query(default="uploaded_pdf"),
    download: bool = Query(default=False),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> Response:
    """Stream an authorized student's resume PDF after verifying admin role and student ownership."""
    pdf_bytes, filename = get_admin_student_resume_pdf(
        profile_id=str(profile_id),
        record_id=str(record_id),
        record_kind=record_kind,
    )
    disposition = "attachment" if download else "inline"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/students/{profile_id}/resumes/{record_id}/pdf/meta")
def admin_student_resume_pdf_meta(
    profile_id: UUID,
    record_id: UUID,
    record_kind: Literal["resume", "uploaded_pdf"] = Query(default="uploaded_pdf"),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> dict:
    """Return page count and filename for an authorized student resume PDF."""
    data = get_admin_student_resume_pdf_meta(
        profile_id=str(profile_id),
        record_id=str(record_id),
        record_kind=record_kind,
    )
    return {
        "message": "Resume PDF metadata fetched successfully",
        "data": data,
    }


@router.get("/students/{profile_id}/resumes/{record_id}/pdf/pages/{page_number}")
def admin_student_resume_pdf_page(
    profile_id: UUID,
    record_id: UUID,
    page_number: int,
    record_kind: Literal["resume", "uploaded_pdf"] = Query(default="uploaded_pdf"),
    zoom: float = Query(default=1.0, ge=0.5, le=2.5),
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> Response:
    """Render one page of an authorized student resume PDF as PNG for modal preview."""
    png_bytes = render_admin_student_resume_page_png(
        profile_id=str(profile_id),
        record_id=str(record_id),
        page_number=page_number,
        record_kind=record_kind,
        zoom=zoom,
    )
    return Response(
        content=png_bytes,
        media_type="image/png",
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/placements", response_model=AdminPlacementsResponse)
def admin_placements_overview(
    _admin_user: AuthenticatedUser = Depends(require_admin),
) -> AdminPlacementsResponse:
    """Return read-only institutional placement funnel, cohort breakdown, and top skills."""
    data = get_admin_placements()
    return AdminPlacementsResponse(
        message="Placement overview fetched successfully",
        data=data,
    )
