"""Admin-only business logic for CareerMind Placement Management."""

from collections import Counter, defaultdict
from datetime import datetime, timezone
import logging
import re
from typing import Any, Dict, List, Optional, Set

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.admin_placements import (
    CompanyCreate,
    CompanyItem,
    CompanyUpdate,
    DriveApplicationCreate,
    DriveApplicationItem,
    DriveApplicationStatusUpdate,
    DriveEligibilityStudentItem,
    DriveStatus,
    EligibilityResult,
    PlacementDriveCreate,
    PlacementDriveItem,
    PlacementDriveStatusUpdate,
    PlacementDriveUpdate,
    PlacementSummaryData,
    StatusHistoryItem,
)
from app.services.admin_service import _compute_profile_completion_pct
from app.services.notification_service import create_notification_safe

logger = logging.getLogger(__name__)


def _handle_placement_db_error(exc: Exception, action: str) -> None:
    if isinstance(exc, HTTPException):
        raise exc
    msg = str(exc)
    if (
        "PGRST205" in msg
        or "Could not find the table" in msg
        or ("relation" in msg and "does not exist" in msg)
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Placement Management database tables are not set up yet. "
                "Please review and run backend/sql/placement_management_tables.sql "
                "in the Supabase SQL Editor."
            ),
        ) from exc
    if "23505" in msg or "duplicate key" in msg.lower():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A duplicate record already exists.",
        ) from exc
    logger.warning("placement_db_error action=%s exc=%s", action, type(exc).__name__)
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Failed to {action}.",
    ) from exc


def _load_student_eligibility_context() -> Dict[str, Any]:
    """Load real student profiles, skills, and resume counts from existing shared tables."""
    profiles_resp = (
        supabase.table("student_profiles")
        .select(
            "id, full_name, course, specialization, graduation_year, target_role, interests, created_at"
        )
        .execute()
    )
    profiles = profiles_resp.data or []

    def _safe_rows(table: str, cols: str) -> List[Dict[str, Any]]:
        try:
            r = supabase.table(table).select(cols).execute()
            return r.data or []
        except Exception:
            return []

    skills_rows = _safe_rows("student_skills", "profile_id, skill_name")
    resumes_rows = _safe_rows("resumes", "profile_id")
    analyses_rows = _safe_rows("resume_analyses", "profile_id")

    skills_by_prof: Dict[str, Set[str]] = defaultdict(set)
    for row in skills_rows:
        pid = str(row.get("profile_id") or "")
        name = str(row.get("skill_name") or "").strip()
        if pid and name:
            skills_by_prof[pid].add(name.lower())

    resume_counts: Counter = Counter()
    for row in resumes_rows:
        if row.get("profile_id"):
            resume_counts[str(row["profile_id"])] += 1
    for row in analyses_rows:
        if row.get("profile_id"):
            resume_counts[str(row["profile_id"])] += 1

    profiles_by_id: Dict[str, Dict[str, Any]] = {}
    for prof in profiles:
        pid = str(prof["id"])
        grad_raw = prof.get("graduation_year")
        grad_year = int(grad_raw) if isinstance(grad_raw, int) else None
        profiles_by_id[pid] = {
            "profile_id": pid,
            "full_name": (prof.get("full_name") or "").strip() or "Unnamed Student",
            "course": (prof.get("course") or "").strip() or None,
            "specialization": (prof.get("specialization") or "").strip() or None,
            "graduation_year": grad_year,
            "profile_completion_pct": _compute_profile_completion_pct(prof),
            "skills_lower": skills_by_prof[pid],
            "skills_count": len(skills_by_prof[pid]),
            "has_resume": resume_counts[pid] > 0,
        }

    return profiles_by_id


_COURSE_CANONICAL_ALIASES = {
    "bca": "bca",
    "bachelor of computer application": "bca",
    "bachelor of computer applications": "bca",
    "mca": "mca",
    "master of computer application": "mca",
    "master of computer applications": "mca",
    "btech": "btech",
    "bachelor of technology": "btech",
    "mtech": "mtech",
    "master of technology": "mtech",
    "be": "be",
    "bachelor of engineering": "be",
    "bsc": "bsc",
    "bachelor of science": "bsc",
    "msc": "msc",
    "master of science": "msc",
    "bba": "bba",
    "bachelor of business administration": "bba",
    "mba": "mba",
    "master of business administration": "mba",
}


def _normalize_course_label(raw: Optional[str]) -> str:
    if not raw:
        return ""
    cleaned = re.sub(r"[.\-]+", " ", str(raw).lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    compact = cleaned.replace(" ", "")
    if compact in _COURSE_CANONICAL_ALIASES:
        return _COURSE_CANONICAL_ALIASES[compact]
    return _COURSE_CANONICAL_ALIASES.get(cleaned, cleaned)


def evaluate_student_eligibility(
    student: Dict[str, Any], drive_row: Dict[str, Any]
) -> EligibilityResult:
    """Deterministically evaluate a student against a placement drive using real stored data only."""
    unmet: List[str] = []

    # 1. Eligible courses
    eligible_courses = [
        str(c).strip()
        for c in (drive_row.get("eligible_courses") or [])
        if str(c).strip()
    ]
    if eligible_courses:
        student_course = (student.get("course") or "").strip()
        allowed_normalized = {_normalize_course_label(c) for c in eligible_courses}
        if not student_course:
            unmet.append(
                f"Course not specified in profile (required: {', '.join(eligible_courses)})"
            )
        elif _normalize_course_label(student_course) not in allowed_normalized:
            unmet.append(
                f"Course '{student_course}' is not in eligible courses ({', '.join(eligible_courses)})"
            )

    # 2. Eligible graduation years
    eligible_years = sorted(
        {int(y) for y in (drive_row.get("eligible_graduation_years") or []) if y is not None}
    )
    if eligible_years:
        student_year = student.get("graduation_year")
        years_label = ", ".join(str(y) for y in eligible_years)
        if student_year is None:
            unmet.append(
                f"Graduation year not specified in profile (required: {years_label})"
            )
        elif int(student_year) not in eligible_years:
            unmet.append(
                f"Graduation year {student_year} is not in eligible years ({years_label})"
            )

    # 3. Minimum profile completion %
    min_pct = int(drive_row.get("min_profile_completion_pct") or 0)
    student_pct = int(student.get("profile_completion_pct") or 0)
    if min_pct > 0 and student_pct < min_pct:
        unmet.append(
            f"Profile completion is {student_pct}% (minimum required: {min_pct}%)"
        )

    # 4. Resume requirement
    if bool(drive_row.get("require_resume")) and not bool(student.get("has_resume")):
        unmet.append("No saved or uploaded resume on file")

    # 5. Required skills
    required_skills = [
        str(s).strip()
        for s in (drive_row.get("required_skills") or [])
        if str(s).strip()
    ]
    student_skills_lower: Set[str] = student.get("skills_lower") or set()
    matched_skills: List[str] = []
    missing_skills: List[str] = []
    for req in required_skills:
        if req.lower() in student_skills_lower:
            matched_skills.append(req)
        else:
            missing_skills.append(req)
    if missing_skills:
        unmet.append(f"Missing required skills: {', '.join(missing_skills)}")

    return EligibilityResult(
        is_eligible=len(unmet) == 0,
        matched_skills=matched_skills,
        missing_skills=missing_skills,
        unmet_criteria=unmet,
    )


def _format_deadline_label(deadline_iso: Optional[str]) -> str:
    if not deadline_iso:
        return "Open until filled"
    try:
        raw = str(deadline_iso).replace("Z", "+00:00")
        parsed = datetime.fromisoformat(raw)
        return parsed.strftime("%b %d, %Y")
    except Exception:
        return str(deadline_iso)[:10]


def _notify_eligible_students_for_drive(
    drive_row: Dict[str, Any], company_name: str
) -> int:
    """Generate deduplicated in-app notifications for all students eligible for an open drive."""
    drive_id = str(drive_row.get("id") or "")
    if not drive_id or str(drive_row.get("status") or "") != "Open":
        return 0

    try:
        students_by_id = _load_student_eligibility_context()
    except Exception as exc:
        logger.warning(
            "placement_drive_notify_skipped drive_id=%s exc=%s",
            drive_id,
            type(exc).__name__,
        )
        return 0

    job_title = str(drive_row.get("job_title") or "Placement Drive")
    company_label = (company_name or "Campus Partner").strip()
    deadline_label = _format_deadline_label(drive_row.get("application_deadline"))
    dedupe_key = f"placement_drive_published:{drive_id}"
    action_url = f"/placement-opportunities?drive={drive_id}"
    sent_count = 0

    for pid, student in students_by_id.items():
        elig = evaluate_student_eligibility(student, drive_row)
        if not elig.is_eligible:
            continue
        created = create_notification_safe(
            profile_id=pid,
            notification_type="application",
            title=f"Placement Drive: {company_label} — {job_title}",
            message=(
                f"New campus placement drive announced by {company_label} for {job_title}. "
                f"Eligibility: Eligible · Application deadline: {deadline_label}."
            ),
            action_url=action_url,
            dedupe_key=dedupe_key,
        )
        if created is not None:
            sent_count += 1

    return sent_count


# ---------------------------------------------------------
# Placement Dashboard Summary
# ---------------------------------------------------------
def get_placement_management_summary() -> PlacementSummaryData:
    try:
        companies = (
            supabase.table("placement_companies").select("id").execute().data or []
        )
        drives = (
            supabase.table("placement_drives").select("id, status").execute().data
            or []
        )
        apps = (
            supabase.table("placement_drive_applications")
            .select("id, profile_id, status")
            .execute()
            .data
            or []
        )
        active_drives = sum(1 for d in drives if str(d.get("status") or "") == "Open")
        selected_profiles = {
            str(a["profile_id"])
            for a in apps
            if str(a.get("status") or "") == "Selected" and a.get("profile_id")
        }
        return PlacementSummaryData(
            total_companies=len(companies),
            active_drives=active_drives,
            total_drives=len(drives),
            total_applicants=len(apps),
            selected_students=len(selected_profiles),
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "load placement dashboard summary")
        return PlacementSummaryData()


# ---------------------------------------------------------
# Company Management
# ---------------------------------------------------------
def list_companies() -> List[CompanyItem]:
    try:
        companies = (
            supabase.table("placement_companies")
            .select("*")
            .order("created_at", desc=True)
            .execute()
            .data
            or []
        )
        drives = (
            supabase.table("placement_drives")
            .select("id, company_id, status")
            .execute()
            .data
            or []
        )
        apps = (
            supabase.table("placement_drive_applications")
            .select("drive_id, status")
            .execute()
            .data
            or []
        )

        drive_to_company: Dict[str, str] = {}
        drives_by_company: Counter = Counter()
        active_by_company: Counter = Counter()
        for d in drives:
            did = str(d.get("id") or "")
            cid = str(d.get("company_id") or "")
            if did and cid:
                drive_to_company[did] = cid
                drives_by_company[cid] += 1
                if str(d.get("status") or "") == "Open":
                    active_by_company[cid] += 1

        apps_by_company: Counter = Counter()
        selected_by_company: Counter = Counter()
        for a in apps:
            cid = drive_to_company.get(str(a.get("drive_id") or ""))
            if cid:
                apps_by_company[cid] += 1
                if str(a.get("status") or "") == "Selected":
                    selected_by_company[cid] += 1

        return [
            CompanyItem(
                id=str(c["id"]),
                name=str(c.get("name") or ""),
                description=c.get("description"),
                website=c.get("website"),
                location=c.get("location"),
                industry=c.get("industry"),
                drives_count=drives_by_company[str(c["id"])],
                active_drives_count=active_by_company[str(c["id"])],
                total_applicants=apps_by_company[str(c["id"])],
                selected_count=selected_by_company[str(c["id"])],
                created_at=c.get("created_at"),
                updated_at=c.get("updated_at"),
            )
            for c in companies
        ]
    except Exception as exc:
        _handle_placement_db_error(exc, "list placement companies")
        return []


def create_company(payload: CompanyCreate, admin_user: AuthenticatedUser) -> CompanyItem:
    try:
        now_iso = datetime.now(timezone.utc).isoformat()
        insert_row = {
            "name": payload.name,
            "description": payload.description,
            "website": payload.website,
            "location": payload.location,
            "industry": payload.industry,
            "created_by": admin_user.id,
            "updated_at": now_iso,
        }
        resp = supabase.table("placement_companies").insert(insert_row).execute()
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Company could not be created.",
            )
        row = resp.data[0]
        return CompanyItem(
            id=str(row["id"]),
            name=str(row.get("name") or ""),
            description=row.get("description"),
            website=row.get("website"),
            location=row.get("location"),
            industry=row.get("industry"),
            created_at=row.get("created_at"),
            updated_at=row.get("updated_at"),
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "create company")
        raise


def update_company(company_id: str, payload: CompanyUpdate) -> CompanyItem:
    try:
        existing = (
            supabase.table("placement_companies")
            .select("*")
            .eq("id", company_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Company not found.",
            )

        updates: Dict[str, Any] = {
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        data_dict = payload.model_dump(exclude_unset=True)
        for field in ("name", "description", "website", "location", "industry"):
            if field in data_dict:
                updates[field] = data_dict[field]

        resp = (
            supabase.table("placement_companies")
            .update(updates)
            .eq("id", company_id)
            .execute()
        )
        row = (resp.data or [existing.data[0]])[0]
        # Recompute counts via list_companies filter or direct item
        companies = list_companies()
        for item in companies:
            if item.id == str(row["id"]):
                return item
        return CompanyItem(
            id=str(row["id"]),
            name=str(row.get("name") or ""),
            description=row.get("description"),
            website=row.get("website"),
            location=row.get("location"),
            industry=row.get("industry"),
            created_at=row.get("created_at"),
            updated_at=row.get("updated_at"),
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "update company")
        raise


# ---------------------------------------------------------
# Placement Drives
# ---------------------------------------------------------
def _serialize_drive(
    row: Dict[str, Any],
    company_names: Dict[str, str],
    app_counts: Dict[str, Counter],
) -> PlacementDriveItem:
    did = str(row["id"])
    cid = str(row["company_id"])
    counts = app_counts.get(did, Counter())
    return PlacementDriveItem(
        id=did,
        company_id=cid,
        company_name=company_names.get(cid, "Unknown Company"),
        job_title=str(row.get("job_title") or ""),
        job_description=row.get("job_description"),
        location=row.get("location"),
        salary_package=row.get("salary_package"),
        eligible_courses=list(row.get("eligible_courses") or []),
        eligible_graduation_years=[
            int(y) for y in (row.get("eligible_graduation_years") or []) if y is not None
        ],
        min_profile_completion_pct=int(row.get("min_profile_completion_pct") or 0),
        require_resume=bool(row.get("require_resume")),
        required_skills=list(row.get("required_skills") or []),
        application_deadline=row.get("application_deadline"),
        status=str(row.get("status") or "Open"),
        applicants_count=sum(counts.values()),
        shortlisted_count=counts["Shortlisted"],
        interview_count=counts["Interview"],
        selected_count=counts["Selected"],
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


def list_drives(
    status_filter: Optional[DriveStatus] = None,
    company_id: Optional[str] = None,
) -> List[PlacementDriveItem]:
    try:
        query = supabase.table("placement_drives").select("*")
        if status_filter:
            query = query.eq("status", status_filter)
        if company_id:
            query = query.eq("company_id", company_id)
        drives = query.order("created_at", desc=True).execute().data or []

        companies = (
            supabase.table("placement_companies")
            .select("id, name")
            .execute()
            .data
            or []
        )
        company_names = {str(c["id"]): str(c.get("name") or "") for c in companies}

        apps = (
            supabase.table("placement_drive_applications")
            .select("drive_id, status")
            .execute()
            .data
            or []
        )
        app_counts: Dict[str, Counter] = defaultdict(Counter)
        for a in apps:
            did = str(a.get("drive_id") or "")
            if did:
                app_counts[did][str(a.get("status") or "Applied")] += 1

        return [_serialize_drive(d, company_names, app_counts) for d in drives]
    except Exception as exc:
        _handle_placement_db_error(exc, "list placement drives")
        return []


def create_drive(
    payload: PlacementDriveCreate, admin_user: AuthenticatedUser
) -> PlacementDriveItem:
    try:
        comp_resp = (
            supabase.table("placement_companies")
            .select("id, name")
            .eq("id", str(payload.company_id))
            .limit(1)
            .execute()
        )
        if not comp_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected company not found.",
            )
        comp = comp_resp.data[0]
        now_iso = datetime.now(timezone.utc).isoformat()
        insert_row = {
            "company_id": str(payload.company_id),
            "job_title": payload.job_title,
            "job_description": payload.job_description,
            "location": payload.location,
            "salary_package": payload.salary_package,
            "eligible_courses": payload.eligible_courses,
            "eligible_graduation_years": payload.eligible_graduation_years,
            "min_profile_completion_pct": payload.min_profile_completion_pct,
            "require_resume": payload.require_resume,
            "required_skills": payload.required_skills,
            "application_deadline": (
                payload.application_deadline.isoformat()
                if payload.application_deadline
                else None
            ),
            "status": "Open",
            "created_by": admin_user.id,
            "updated_at": now_iso,
        }
        resp = supabase.table("placement_drives").insert(insert_row).execute()
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Placement drive could not be created.",
            )
        row = resp.data[0]
        company_name = str(comp.get("name") or "")
        _notify_eligible_students_for_drive(row, company_name)
        return _serialize_drive(
            row,
            {str(comp["id"]): company_name},
            {},
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "create placement drive")
        raise


def update_drive(
    drive_id: str, payload: PlacementDriveUpdate
) -> PlacementDriveItem:
    try:
        existing = (
            supabase.table("placement_drives")
            .select("*")
            .eq("id", drive_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Placement drive not found.",
            )

        updates: Dict[str, Any] = {
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        data_dict = payload.model_dump(exclude_unset=True)
        if "company_id" in data_dict and data_dict["company_id"] is not None:
            cid = str(data_dict["company_id"])
            comp = (
                supabase.table("placement_companies")
                .select("id")
                .eq("id", cid)
                .limit(1)
                .execute()
            )
            if not comp.data:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Selected company not found.",
                )
            updates["company_id"] = cid

        for field in (
            "job_title",
            "job_description",
            "location",
            "salary_package",
            "eligible_courses",
            "eligible_graduation_years",
            "min_profile_completion_pct",
            "require_resume",
            "required_skills",
        ):
            if field in data_dict:
                updates[field] = data_dict[field]

        if "application_deadline" in data_dict:
            dl = data_dict["application_deadline"]
            updates["application_deadline"] = dl.isoformat() if dl else None

        updated_resp = (
            supabase.table("placement_drives")
            .update(updates)
            .eq("id", drive_id)
            .execute()
        )
        updated_drive_row = (updated_resp.data or [{**existing.data[0], **updates}])[0]
        drives = list_drives()
        for item in drives:
            if item.id == drive_id:
                if item.status == "Open":
                    _notify_eligible_students_for_drive(
                        updated_drive_row, item.company_name
                    )
                return item
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Placement drive not found.",
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "update placement drive")
        raise


def update_drive_status(
    drive_id: str, payload: PlacementDriveStatusUpdate
) -> PlacementDriveItem:
    try:
        existing = (
            supabase.table("placement_drives")
            .select("*")
            .eq("id", drive_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Placement drive not found.",
            )
        prev_row = existing.data[0]
        supabase.table("placement_drives").update(
            {
                "status": payload.status,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
        ).eq("id", drive_id).execute()
        drives = list_drives()
        for item in drives:
            if item.id == drive_id:
                if payload.status == "Open" and str(prev_row.get("status") or "") != "Open":
                    updated_drive_row = {**prev_row, "status": "Open"}
                    _notify_eligible_students_for_drive(updated_drive_row, item.company_name)
                return item
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Placement drive not found.",
        )
    except Exception as exc:
        _handle_placement_db_error(exc, "update placement drive status")
        raise


# ---------------------------------------------------------
# Drive Applications, Status History & Eligibility
# ---------------------------------------------------------
def _get_drive_or_404(drive_id: str) -> Dict[str, Any]:
    resp = (
        supabase.table("placement_drives")
        .select("*")
        .eq("id", drive_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Placement drive not found.",
        )
    return resp.data[0]


def _serialize_drive_application(
    app_row: Dict[str, Any],
    student: Dict[str, Any],
    drive_row: Dict[str, Any],
    history_rows: List[Dict[str, Any]],
) -> DriveApplicationItem:
    eligibility = evaluate_student_eligibility(student, drive_row)
    sorted_history = sorted(
        history_rows,
        key=lambda h: str(h.get("changed_at") or ""),
        reverse=True,
    )
    return DriveApplicationItem(
        id=str(app_row["id"]),
        drive_id=str(app_row["drive_id"]),
        profile_id=str(app_row["profile_id"]),
        student_name=student["full_name"],
        course=student.get("course"),
        specialization=student.get("specialization"),
        graduation_year=student.get("graduation_year"),
        profile_completion_pct=student.get("profile_completion_pct", 0),
        has_resume=bool(student.get("has_resume")),
        status=str(app_row.get("status") or "Applied"),
        notes=app_row.get("notes"),
        applied_at=app_row.get("applied_at"),
        updated_at=app_row.get("updated_at"),
        eligibility=eligibility,
        status_history=[
            StatusHistoryItem(
                id=str(h["id"]),
                from_status=h.get("from_status"),
                to_status=str(h.get("to_status") or "Applied"),
                changed_by=str(h["changed_by"]) if h.get("changed_by") else None,
                note=h.get("note"),
                changed_at=h.get("changed_at"),
            )
            for h in sorted_history
            if h.get("id")
        ],
    )


def list_drive_applications(drive_id: str) -> List[DriveApplicationItem]:
    try:
        drive_row = _get_drive_or_404(drive_id)
        apps = (
            supabase.table("placement_drive_applications")
            .select("*")
            .eq("drive_id", drive_id)
            .order("applied_at", desc=True)
            .execute()
            .data
            or []
        )
        if not apps:
            return []

        students_by_id = _load_student_eligibility_context()
        app_ids = [str(a["id"]) for a in apps if a.get("id")]
        history_by_app: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        if app_ids:
            hist_rows = (
                supabase.table("placement_application_status_history")
                .select("*")
                .in_("application_id", app_ids)
                .execute()
                .data
                or []
            )
            for h in hist_rows:
                history_by_app[str(h.get("application_id") or "")].append(h)

        result: List[DriveApplicationItem] = []
        for a in apps:
            pid = str(a["profile_id"])
            student = students_by_id.get(
                pid,
                {
                    "profile_id": pid,
                    "full_name": "Unnamed Student",
                    "course": None,
                    "specialization": None,
                    "graduation_year": None,
                    "profile_completion_pct": 0,
                    "skills_lower": set(),
                    "has_resume": False,
                },
            )
            result.append(
                _serialize_drive_application(
                    a, student, drive_row, history_by_app.get(str(a["id"]), [])
                )
            )
        return result
    except Exception as exc:
        _handle_placement_db_error(exc, "list drive applications")
        return []


def create_drive_application(
    drive_id: str,
    payload: DriveApplicationCreate,
    admin_user: AuthenticatedUser,
) -> DriveApplicationItem:
    try:
        drive_row = _get_drive_or_404(drive_id)
        if str(drive_row.get("status") or "") == "Cancelled":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot add applications to a cancelled placement drive.",
            )

        pid = str(payload.profile_id)
        students_by_id = _load_student_eligibility_context()
        student = students_by_id.get(pid)
        if not student:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Student profile not found.",
            )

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
                detail="This student has already applied to this placement drive.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        insert_app = {
            "drive_id": drive_id,
            "profile_id": pid,
            "status": "Applied",
            "notes": payload.notes,
            "applied_at": now_iso,
            "updated_at": now_iso,
        }
        resp = (
            supabase.table("placement_drive_applications")
            .insert(insert_app)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Application could not be recorded.",
            )
        app_row = resp.data[0]
        app_id = str(app_row["id"])

        hist_resp = (
            supabase.table("placement_application_status_history")
            .insert(
                {
                    "application_id": app_id,
                    "from_status": None,
                    "to_status": "Applied",
                    "changed_by": admin_user.id,
                    "note": payload.notes or "Application recorded",
                    "changed_at": now_iso,
                }
            )
            .execute()
        )
        history_rows = hist_resp.data or []
        return _serialize_drive_application(app_row, student, drive_row, history_rows)
    except Exception as exc:
        _handle_placement_db_error(exc, "create drive application")
        raise


def update_drive_application_status(
    application_id: str,
    payload: DriveApplicationStatusUpdate,
    admin_user: AuthenticatedUser,
) -> DriveApplicationItem:
    try:
        app_resp = (
            supabase.table("placement_drive_applications")
            .select("*")
            .eq("id", application_id)
            .limit(1)
            .execute()
        )
        if not app_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Drive application not found.",
            )
        existing = app_resp.data[0]
        previous_status = str(existing.get("status") or "Applied")
        new_status = payload.status
        now_iso = datetime.now(timezone.utc).isoformat()

        updates: Dict[str, Any] = {
            "status": new_status,
            "updated_at": now_iso,
        }
        if payload.note is not None:
            updates["notes"] = payload.note

        updated_resp = (
            supabase.table("placement_drive_applications")
            .update(updates)
            .eq("id", application_id)
            .execute()
        )
        updated_row = (updated_resp.data or [{**existing, **updates}])[0]

        # Record traceable audit entry in status history
        if previous_status != new_status or payload.note:
            supabase.table("placement_application_status_history").insert(
                {
                    "application_id": application_id,
                    "from_status": previous_status,
                    "to_status": new_status,
                    "changed_by": admin_user.id,
                    "note": payload.note,
                    "changed_at": now_iso,
                }
            ).execute()

        drive_row = _get_drive_or_404(str(updated_row["drive_id"]))
        students_by_id = _load_student_eligibility_context()
        pid = str(updated_row["profile_id"])
        if previous_status != new_status:
            job_title = str(drive_row.get("job_title") or "Placement Drive")
            create_notification_safe(
                profile_id=pid,
                notification_type="application",
                title=f"Application Status Update: {new_status}",
                message=f"Your campus placement application for {job_title} was updated from {previous_status} to {new_status}.",
                action_url="/placement-opportunities?tab=applications",
                dedupe_key=f"placement_app_status:{application_id}:{new_status}",
            )
        student = students_by_id.get(
            pid,
            {
                "profile_id": pid,
                "full_name": "Unnamed Student",
                "course": None,
                "specialization": None,
                "graduation_year": None,
                "profile_completion_pct": 0,
                "skills_lower": set(),
                "has_resume": False,
            },
        )
        hist_rows = (
            supabase.table("placement_application_status_history")
            .select("*")
            .eq("application_id", application_id)
            .execute()
            .data
            or []
        )
        return _serialize_drive_application(updated_row, student, drive_row, hist_rows)
    except Exception as exc:
        _handle_placement_db_error(exc, "update drive application status")
        raise


def list_drive_eligibility(drive_id: str) -> List[DriveEligibilityStudentItem]:
    try:
        drive_row = _get_drive_or_404(drive_id)
        students_by_id = _load_student_eligibility_context()
        apps = (
            supabase.table("placement_drive_applications")
            .select("profile_id, status")
            .eq("drive_id", drive_id)
            .execute()
            .data
            or []
        )
        app_status_by_prof = {
            str(a["profile_id"]): str(a.get("status") or "Applied")
            for a in apps
            if a.get("profile_id")
        }

        items: List[DriveEligibilityStudentItem] = []
        for pid, student in students_by_id.items():
            eligibility = evaluate_student_eligibility(student, drive_row)
            items.append(
                DriveEligibilityStudentItem(
                    profile_id=pid,
                    student_name=student["full_name"],
                    course=student.get("course"),
                    specialization=student.get("specialization"),
                    graduation_year=student.get("graduation_year"),
                    profile_completion_pct=student.get("profile_completion_pct", 0),
                    has_resume=bool(student.get("has_resume")),
                    skills_count=int(student.get("skills_count") or 0),
                    already_applied=pid in app_status_by_prof,
                    application_status=app_status_by_prof.get(pid),
                    eligibility=eligibility,
                )
            )

        items.sort(
            key=lambda x: (not x.eligibility.is_eligible, x.student_name.lower())
        )
        return items
    except Exception as exc:
        _handle_placement_db_error(exc, "evaluate student eligibility")
        return []
