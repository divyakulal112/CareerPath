"""Student-only business logic for viewing open campus placement drives and applying."""

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.admin_placements import EligibilityResult, StatusHistoryItem
from app.schemas.student_placements import (
    StudentPlacementApplicationItem,
    StudentPlacementCompanyInfo,
    StudentPlacementDriveItem,
)
from app.services.admin_placement_service import (
    _handle_placement_db_error,
    evaluate_student_eligibility,
)
from app.services.admin_service import _compute_profile_completion_pct


def _is_deadline_passed(deadline_iso: Optional[str]) -> bool:
    if not deadline_iso:
        return False
    try:
        raw = str(deadline_iso).replace("Z", "+00:00")
        parsed = datetime.fromisoformat(raw)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return datetime.now(timezone.utc) > parsed
    except Exception:
        return False


def _load_authenticated_student_context(
    current_user: AuthenticatedUser,
) -> Optional[Dict[str, Any]]:
    """Resolve the authenticated student's own profile, skills, and resume presence."""
    prof_resp = (
        supabase.table("student_profiles")
        .select(
            "id, full_name, course, specialization, graduation_year, target_role, interests, created_at"
        )
        .eq("user_id", current_user.id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not prof_resp.data:
        return None
    prof = prof_resp.data[0]
    pid = str(prof["id"])

    def _safe_profile_rows(table: str, cols: str) -> List[Dict[str, Any]]:
        try:
            r = supabase.table(table).select(cols).eq("profile_id", pid).execute()
            return r.data or []
        except Exception:
            return []

    skills_rows = _safe_profile_rows("student_skills", "skill_name")
    resumes_rows = _safe_profile_rows("resumes", "id")
    analyses_rows = _safe_profile_rows("resume_analyses", "id")

    skills_lower = {
        str(r.get("skill_name") or "").strip().lower()
        for r in skills_rows
        if str(r.get("skill_name") or "").strip()
    }
    grad_raw = prof.get("graduation_year")
    grad_year = int(grad_raw) if isinstance(grad_raw, int) else None

    return {
        "profile_id": pid,
        "full_name": (prof.get("full_name") or "").strip() or "Student",
        "course": (prof.get("course") or "").strip() or None,
        "specialization": (prof.get("specialization") or "").strip() or None,
        "graduation_year": grad_year,
        "profile_completion_pct": _compute_profile_completion_pct(prof),
        "skills_lower": skills_lower,
        "has_resume": (len(resumes_rows) + len(analyses_rows)) > 0,
    }


def list_student_open_drives(
    current_user: AuthenticatedUser,
) -> List[StudentPlacementDriveItem]:
    """Return open campus placement drives with real eligibility for the logged-in student."""
    try:
        student = _load_authenticated_student_context(current_user)
        drives = (
            supabase.table("placement_drives")
            .select("*")
            .eq("status", "Open")
            .order("created_at", desc=True)
            .execute()
            .data
            or []
        )
        if not drives:
            return []

        companies = (
            supabase.table("placement_companies").select("*").execute().data or []
        )
        companies_by_id = {str(c["id"]): c for c in companies if c.get("id")}

        apps_by_drive: Dict[str, Dict[str, Any]] = {}
        if student:
            my_apps = (
                supabase.table("placement_drive_applications")
                .select("id, drive_id, status, applied_at")
                .eq("profile_id", student["profile_id"])
                .execute()
                .data
                or []
            )
            for app_row in my_apps:
                apps_by_drive[str(app_row["drive_id"])] = app_row

        items: List[StudentPlacementDriveItem] = []
        for drive in drives:
            did = str(drive["id"])
            cid = str(drive["company_id"])
            comp = companies_by_id.get(cid, {})
            company_info = StudentPlacementCompanyInfo(
                id=cid,
                name=str(comp.get("name") or "Campus Partner"),
                description=comp.get("description"),
                website=comp.get("website"),
                location=comp.get("location"),
                industry=comp.get("industry"),
            )

            if student:
                eligibility = evaluate_student_eligibility(student, drive)
            else:
                eligibility = EligibilityResult(
                    is_eligible=False,
                    matched_skills=[],
                    missing_skills=list(drive.get("required_skills") or []),
                    unmet_criteria=[
                        "Complete your Student Profile before applying to campus placement drives."
                    ],
                )

            existing_app = apps_by_drive.get(did)
            items.append(
                StudentPlacementDriveItem(
                    id=did,
                    company=company_info,
                    job_title=str(drive.get("job_title") or ""),
                    job_description=drive.get("job_description"),
                    location=drive.get("location"),
                    salary_package=drive.get("salary_package"),
                    eligible_courses=list(drive.get("eligible_courses") or []),
                    eligible_graduation_years=[
                        int(y)
                        for y in (drive.get("eligible_graduation_years") or [])
                        if y is not None
                    ],
                    min_profile_completion_pct=int(
                        drive.get("min_profile_completion_pct") or 0
                    ),
                    require_resume=bool(drive.get("require_resume")),
                    required_skills=list(drive.get("required_skills") or []),
                    application_deadline=drive.get("application_deadline"),
                    is_deadline_passed=_is_deadline_passed(
                        drive.get("application_deadline")
                    ),
                    status=str(drive.get("status") or "Open"),
                    created_at=drive.get("created_at"),
                    eligibility=eligibility,
                    already_applied=existing_app is not None,
                    application_id=(
                        str(existing_app["id"]) if existing_app else None
                    ),
                    application_status=(
                        str(existing_app.get("status") or "Applied")
                        if existing_app
                        else None
                    ),
                    applied_at=(
                        existing_app.get("applied_at") if existing_app else None
                    ),
                )
            )
        return items
    except Exception as exc:
        _handle_placement_db_error(exc, "load placement opportunities")
        return []


def get_student_placement_drive_detail(
    current_user: AuthenticatedUser, drive_id: str
) -> StudentPlacementDriveItem:
    """Return details for a specific placement drive (even if Closed/Cancelled) for deep-link navigation."""
    try:
        drive_resp = (
            supabase.table("placement_drives")
            .select("*")
            .eq("id", drive_id)
            .limit(1)
            .execute()
        )
        if not drive_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Placement drive not found.",
            )
        drive = drive_resp.data[0]
        cid = str(drive["company_id"])
        comp_resp = (
            supabase.table("placement_companies")
            .select("*")
            .eq("id", cid)
            .limit(1)
            .execute()
        )
        comp = comp_resp.data[0] if comp_resp.data else {}
        company_info = StudentPlacementCompanyInfo(
            id=cid,
            name=str(comp.get("name") or "Campus Partner"),
            description=comp.get("description"),
            website=comp.get("website"),
            location=comp.get("location"),
            industry=comp.get("industry"),
        )

        student = _load_authenticated_student_context(current_user)
        existing_app = None
        if student:
            eligibility = evaluate_student_eligibility(student, drive)
            app_resp = (
                supabase.table("placement_drive_applications")
                .select("id, drive_id, status, applied_at")
                .eq("drive_id", drive_id)
                .eq("profile_id", student["profile_id"])
                .limit(1)
                .execute()
            )
            if app_resp.data:
                existing_app = app_resp.data[0]
        else:
            eligibility = EligibilityResult(
                is_eligible=False,
                matched_skills=[],
                missing_skills=list(drive.get("required_skills") or []),
                unmet_criteria=[
                    "Complete your Student Profile before applying to campus placement drives."
                ],
            )

        return StudentPlacementDriveItem(
            id=str(drive["id"]),
            company=company_info,
            job_title=str(drive.get("job_title") or ""),
            job_description=drive.get("job_description"),
            location=drive.get("location"),
            salary_package=drive.get("salary_package"),
            eligible_courses=list(drive.get("eligible_courses") or []),
            eligible_graduation_years=[
                int(y)
                for y in (drive.get("eligible_graduation_years") or [])
                if y is not None
            ],
            min_profile_completion_pct=int(
                drive.get("min_profile_completion_pct") or 0
            ),
            require_resume=bool(drive.get("require_resume")),
            required_skills=list(drive.get("required_skills") or []),
            application_deadline=drive.get("application_deadline"),
            is_deadline_passed=_is_deadline_passed(drive.get("application_deadline")),
            status=str(drive.get("status") or "Open"),
            created_at=drive.get("created_at"),
            eligibility=eligibility,
            already_applied=existing_app is not None,
            application_id=str(existing_app["id"]) if existing_app else None,
            application_status=(
                str(existing_app.get("status") or "Applied") if existing_app else None
            ),
            applied_at=existing_app.get("applied_at") if existing_app else None,
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "load placement drive details")
        raise


def apply_to_placement_drive(
    current_user: AuthenticatedUser, drive_id: str
) -> StudentPlacementApplicationItem:
    """Allow an authenticated eligible student to apply to an open campus placement drive."""
    try:
        student = _load_authenticated_student_context(current_user)
        if not student:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please complete and save your Student Profile before applying.",
            )

        drive_resp = (
            supabase.table("placement_drives")
            .select("*")
            .eq("id", drive_id)
            .limit(1)
            .execute()
        )
        if not drive_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Placement drive not found.",
            )
        drive = drive_resp.data[0]
        if str(drive.get("status") or "") != "Open":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This placement drive is no longer accepting applications.",
            )
        if _is_deadline_passed(drive.get("application_deadline")):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The application deadline for this placement drive has passed.",
            )

        eligibility = evaluate_student_eligibility(student, drive)
        if not eligibility.is_eligible:
            reasons = "; ".join(eligibility.unmet_criteria)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"You do not meet the eligibility criteria for this drive: {reasons}",
            )

        pid = student["profile_id"]
        dup = (
            supabase.table("placement_drive_applications")
            .select("id")
            .eq("drive_id", drive_id)
            .eq("profile_id", pid)
            .limit(1)
            .execute()
        )
        if dup.data:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You have already applied to this placement drive.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        insert_resp = (
            supabase.table("placement_drive_applications")
            .insert(
                {
                    "drive_id": drive_id,
                    "profile_id": pid,
                    "status": "Applied",
                    "notes": None,
                    "applied_at": now_iso,
                    "updated_at": now_iso,
                }
            )
            .execute()
        )
        if not insert_resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Application could not be submitted.",
            )
        app_row = insert_resp.data[0]
        app_id = str(app_row["id"])

        hist_resp = (
            supabase.table("placement_application_status_history")
            .insert(
                {
                    "application_id": app_id,
                    "from_status": None,
                    "to_status": "Applied",
                    "changed_by": current_user.id,
                    "note": "Applied via Student Portal",
                    "changed_at": now_iso,
                }
            )
            .execute()
        )
        hist_rows = hist_resp.data or []

        comp_resp = (
            supabase.table("placement_companies")
            .select("name, industry")
            .eq("id", str(drive["company_id"]))
            .limit(1)
            .execute()
        )
        comp = comp_resp.data[0] if comp_resp.data else {}

        return StudentPlacementApplicationItem(
            id=app_id,
            drive_id=drive_id,
            job_title=str(drive.get("job_title") or ""),
            company_name=str(comp.get("name") or "Campus Partner"),
            company_industry=comp.get("industry"),
            location=drive.get("location"),
            salary_package=drive.get("salary_package"),
            drive_status=str(drive.get("status") or "Open"),
            application_deadline=drive.get("application_deadline"),
            status="Applied",
            applied_at=app_row.get("applied_at"),
            updated_at=app_row.get("updated_at"),
            status_history=[
                StatusHistoryItem(
                    id=str(h["id"]),
                    from_status=h.get("from_status"),
                    to_status=str(h.get("to_status") or "Applied"),
                    changed_by=str(h["changed_by"]) if h.get("changed_by") else None,
                    note=h.get("note"),
                    changed_at=h.get("changed_at"),
                )
                for h in hist_rows
                if h.get("id")
            ],
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "submit placement drive application")
        raise


def list_my_placement_applications(
    current_user: AuthenticatedUser,
) -> List[StudentPlacementApplicationItem]:
    """Return only the authenticated student's own campus placement drive applications."""
    try:
        student = _load_authenticated_student_context(current_user)
        if not student:
            return []

        my_apps = (
            supabase.table("placement_drive_applications")
            .select("*")
            .eq("profile_id", student["profile_id"])
            .order("applied_at", desc=True)
            .execute()
            .data
            or []
        )
        if not my_apps:
            return []

        drive_ids = list({str(a["drive_id"]) for a in my_apps if a.get("drive_id")})
        drives_rows = (
            supabase.table("placement_drives")
            .select("*")
            .in_("id", drive_ids)
            .execute()
            .data
            or []
        )
        drives_by_id = {str(d["id"]): d for d in drives_rows if d.get("id")}

        company_ids = list(
            {str(d["company_id"]) for d in drives_rows if d.get("company_id")}
        )
        companies_rows = (
            supabase.table("placement_companies")
            .select("id, name, industry")
            .in_("id", company_ids)
            .execute()
            .data
            or []
        )
        companies_by_id = {str(c["id"]): c for c in companies_rows if c.get("id")}

        app_ids = [str(a["id"]) for a in my_apps if a.get("id")]
        hist_rows = (
            supabase.table("placement_application_status_history")
            .select("*")
            .in_("application_id", app_ids)
            .execute()
            .data
            or []
        )
        hist_by_app: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for h in hist_rows:
            hist_by_app[str(h.get("application_id") or "")].append(h)

        items: List[StudentPlacementApplicationItem] = []
        for a in my_apps:
            aid = str(a["id"])
            did = str(a["drive_id"])
            drive = drives_by_id.get(did, {})
            comp = companies_by_id.get(str(drive.get("company_id") or ""), {})
            ordered_hist = sorted(
                hist_by_app.get(aid, []),
                key=lambda h: str(h.get("changed_at") or ""),
                reverse=True,
            )
            items.append(
                StudentPlacementApplicationItem(
                    id=aid,
                    drive_id=did,
                    job_title=str(drive.get("job_title") or "Placement Drive"),
                    company_name=str(comp.get("name") or "Campus Partner"),
                    company_industry=comp.get("industry"),
                    location=drive.get("location"),
                    salary_package=drive.get("salary_package"),
                    drive_status=str(drive.get("status") or "Open"),
                    application_deadline=drive.get("application_deadline"),
                    status=str(a.get("status") or "Applied"),
                    applied_at=a.get("applied_at"),
                    updated_at=a.get("updated_at"),
                    status_history=[
                        StatusHistoryItem(
                            id=str(h["id"]),
                            from_status=h.get("from_status"),
                            to_status=str(h.get("to_status") or "Applied"),
                            changed_by=(
                                str(h["changed_by"]) if h.get("changed_by") else None
                            ),
                            note=h.get("note"),
                            changed_at=h.get("changed_at"),
                        )
                        for h in ordered_hist
                        if h.get("id")
                    ],
                )
            )
        return items
    except Exception as exc:
        _handle_placement_db_error(exc, "load your placement applications")
        return []
