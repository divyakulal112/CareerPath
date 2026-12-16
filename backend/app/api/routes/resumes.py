"""Authenticated FastAPI routes for Resume Builder, Analyzer, PDF Export, and Career Matching."""

import re
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.resume import (
    AnalysisListResponse,
    AnalysisSingleResponse,
    CareerMatchRequest,
    ResumeAnalysisJobResponse,
    ResumeAnalysisResponse,
    ResumeCreate,
    ResumeDeleteResponse,
    ResumeExportRequest,
    ResumeListResponse,
    ResumeSingleResponse,
    ResumeUpdate,
    RoleMatchResponse,
    SaveAnalysisRequest,
)
from app.services.resume_jobs import create_analysis_job, get_analysis_job
from app.services.resume_parser import (
    MAX_PDF_BYTES,
    match_resume_to_role,
    render_resume_pdf,
)
from app.services.resume_service import (
    analyze_uploaded_pdf,
    create_my_resume,
    delete_my_analysis,
    delete_my_resume,
    list_my_analyses,
    list_my_resumes,
    save_my_analysis,
    update_my_resume,
)

router = APIRouter(prefix="/api/resumes", tags=["Resumes"])


@router.get("/me", response_model=ResumeListResponse)
def get_my_resumes(
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeListResponse:
    """Return all saved resumes for the authenticated student."""
    resumes = list_my_resumes(current_user)
    return ResumeListResponse(
        message="Resumes fetched successfully",
        data=resumes,
    )


@router.post("", response_model=ResumeSingleResponse, status_code=status.HTTP_201_CREATED)
def create_resume(
    payload: ResumeCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeSingleResponse:
    """Create a new saved resume for the authenticated student."""
    created = create_my_resume(current_user, payload)
    return ResumeSingleResponse(
        message="Resume saved successfully",
        data=created,
    )


@router.post("/export-pdf")
def export_resume_pdf(
    payload: ResumeExportRequest,
    _current_user: AuthenticatedUser = Depends(require_student),
) -> Response:
    """Render an ATS-friendly PDF from the submitted resume content using PyMuPDF."""
    pdf_bytes = render_resume_pdf(
        title=payload.title,
        template=payload.template,
        content=payload.content,
    )
    safe_slug = re.sub(r"[^A-Za-z0-9_-]+", "_", payload.title.strip() or "CareerMind_Resume")
    filename = f"{safe_slug[:60]}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@router.post("/analyze", response_model=ResumeAnalysisResponse)
async def analyze_resume(
    file: UploadFile = File(...),
    target_role: Optional[str] = Form(default=None),
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeAnalysisResponse:
    """Validate and analyze an uploaded PDF resume with PyMuPDF."""
    file_name = file.filename or "resume.pdf"
    content_type = (file.content_type or "").lower()
    if not file_name.lower().endswith(".pdf") and content_type not in {
        "application/pdf",
        "application/octet-stream",
        "",
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files (.pdf) are supported for resume analysis.",
        )

    file_bytes = await file.read(MAX_PDF_BYTES + 1)
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )
    if len(file_bytes) > MAX_PDF_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PDF file exceeds the 5 MB size limit.",
        )

    result = analyze_uploaded_pdf(
        current_user=current_user,
        file_name=file_name,
        file_bytes=file_bytes,
        target_role=target_role,
    )
    return ResumeAnalysisResponse(
        message="Resume analyzed successfully",
        data=result,
    )


@router.post(
    "/analyze-async",
    response_model=ResumeAnalysisJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def start_resume_analysis_job(
    file: UploadFile = File(...),
    target_role: Optional[str] = Form(default=None),
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeAnalysisJobResponse:
    """Extract PDF immediately and run Gemini contextual critique as a background job."""
    file_name = file.filename or "resume.pdf"
    content_type = (file.content_type or "").lower()
    if not file_name.lower().endswith(".pdf") and content_type not in {
        "application/pdf",
        "application/octet-stream",
        "",
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files (.pdf) are supported for resume analysis.",
        )

    file_bytes = await file.read(MAX_PDF_BYTES + 1)
    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )
    if len(file_bytes) > MAX_PDF_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="PDF file exceeds the 5 MB size limit.",
        )

    job = create_analysis_job(
        current_user=current_user,
        file_name=file_name,
        file_bytes=file_bytes,
        target_role=target_role,
    )
    return ResumeAnalysisJobResponse(
        message=(
            "Existing analysis job is already in progress"
            if job.deduplicated
            else "Resume analysis job started"
        ),
        data=job,
    )


@router.get("/analyze/jobs/{job_id}", response_model=ResumeAnalysisJobResponse)
def poll_resume_analysis_job(
    job_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeAnalysisJobResponse:
    """Poll status and retrieve results for an owned background resume analysis job."""
    job = get_analysis_job(current_user, str(job_id))
    return ResumeAnalysisJobResponse(
        message=f"Analysis job status: {job.status}",
        data=job,
    )


@router.post("/match-role", response_model=RoleMatchResponse)
def match_role(
    payload: CareerMatchRequest,
    _current_user: AuthenticatedUser = Depends(require_student),
) -> RoleMatchResponse:
    """Compare resume skills against a target career role rubric."""
    match_result = match_resume_to_role(payload.skills, payload.target_role)
    return RoleMatchResponse(
        message="Career role comparison completed",
        data=match_result,
    )


@router.get("/analyses/me", response_model=AnalysisListResponse)
def get_my_analyses(
    current_user: AuthenticatedUser = Depends(require_student),
) -> AnalysisListResponse:
    """Return all saved resume analyses for the authenticated student."""
    analyses = list_my_analyses(current_user)
    return AnalysisListResponse(
        message="Saved resume analyses fetched successfully",
        data=analyses,
    )


@router.post(
    "/analyses",
    response_model=AnalysisSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def save_analysis(
    payload: SaveAnalysisRequest,
    current_user: AuthenticatedUser = Depends(require_student),
) -> AnalysisSingleResponse:
    """Save a resume analysis result to Supabase for the authenticated student."""
    saved = save_my_analysis(current_user, payload)
    return AnalysisSingleResponse(
        message="Resume analysis saved successfully",
        data=saved,
    )


@router.delete("/analyses/{analysis_id}", response_model=ResumeDeleteResponse)
def delete_analysis(
    analysis_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeDeleteResponse:
    """Delete a saved resume analysis owned by the authenticated student."""
    deleted_id = delete_my_analysis(current_user, str(analysis_id))
    return ResumeDeleteResponse(
        message="Resume analysis deleted successfully",
        deleted_id=deleted_id,
    )


@router.patch("/{resume_id}", response_model=ResumeSingleResponse)
def update_resume(
    resume_id: UUID,
    payload: ResumeUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeSingleResponse:
    """Update a saved resume owned by the authenticated student."""
    updated = update_my_resume(current_user, str(resume_id), payload)
    return ResumeSingleResponse(
        message="Resume updated successfully",
        data=updated,
    )


@router.delete("/{resume_id}", response_model=ResumeDeleteResponse)
def delete_resume(
    resume_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> ResumeDeleteResponse:
    """Delete a saved resume owned by the authenticated student."""
    deleted_id = delete_my_resume(current_user, str(resume_id))
    return ResumeDeleteResponse(
        message="Resume deleted successfully",
        deleted_id=deleted_id,
    )
