"""Read-only institutional analytics and student directory service for verified administrators."""

from collections import Counter, defaultdict
import logging
import math
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import HTTPException, status
import pymupdf

from app.database import supabase
from app.schemas.resume import ResumeContent
from app.services.resume_parser import render_resume_pdf
from app.services.resume_service import RESUME_STORAGE_BUCKET
from app.schemas.admin import (
    AdminOverviewData,
    AdminPlacementCohortItem,
    AdminPlacementFunnel,
    AdminPlacementsData,
    AdminStudentAchievementItem,
    AdminStudentApplicationItem,
    AdminStudentDetailData,
    AdminStudentGoalItem,
    AdminStudentInterviewItem,
    AdminStudentListData,
    AdminStudentResumeItem,
    AdminStudentSkillItem,
    AdminStudentSummary,
    AdminTopSkillItem,
    ReadinessFilter,
)

logger = logging.getLogger(__name__)

SUBMITTED_APP_STATUSES = {"Applied", "Interview", "Offer", "Rejected", "Withdrawn"}


def _safe_select_rows(table_name: str, columns: str) -> List[Dict[str, Any]]:
    """Read rows from a shared Supabase table, gracefully returning [] if an optional table is absent."""
    try:
        resp = supabase.table(table_name).select(columns).execute()
        return resp.data or []
    except Exception as exc:
        logger.warning(
            "admin_read_table_skipped table=%s exc=%s",
            table_name,
            type(exc).__name__,
        )
        return []


def _compute_profile_completion_pct(profile_row: Dict[str, Any]) -> int:
    completed = 0
    for field in ("full_name", "course", "specialization", "target_role"):
        val = profile_row.get(field)
        if isinstance(val, str) and val.strip():
            completed += 1
    if profile_row.get("graduation_year"):
        completed += 1
    interests = profile_row.get("interests")
    if isinstance(interests, list) and any(str(i).strip() for i in interests):
        completed += 1
    return round((completed / 6) * 100)


def _load_shared_dataset() -> Dict[str, List[Dict[str, Any]]]:
    """Load read-only snapshots from existing shared student tables (no duplicate admin tables)."""
    return {
        "profiles": _safe_select_rows(
            "student_profiles",
            "id, full_name, course, specialization, graduation_year, target_role, interests, created_at",
        ),
        "skills": _safe_select_rows(
            "student_skills",
            "profile_id, skill_name, category, proficiency",
        ),
        "goals": _safe_select_rows(
            "career_goals",
            "id, profile_id, target_role, status",
        ),
        "tasks": _safe_select_rows(
            "roadmap_tasks",
            "goal_id, status",
        ),
        "resumes": _safe_select_rows(
            "resumes",
            "id, profile_id",
        ),
        "resume_analyses": _safe_select_rows(
            "resume_analyses",
            "id, profile_id",
        ),
        "applications": _safe_select_rows(
            "student_applications",
            "id, profile_id, status",
        ),
        "interviews": _safe_select_rows(
            "interview_sessions",
            "id, profile_id, status",
        ),
        "achievements": _safe_select_rows(
            "student_achievements",
            "profile_id, achievement_key",
        ),
    }


def _build_student_summaries(
    dataset: Dict[str, List[Dict[str, Any]]]
) -> List[AdminStudentSummary]:
    skills_by_prof: Counter = Counter()
    for r in dataset["skills"]:
        if r.get("profile_id"):
            skills_by_prof[str(r["profile_id"])] += 1

    goals_by_prof: Counter = Counter()
    goal_to_prof: Dict[str, str] = {}
    for g in dataset["goals"]:
        gid = str(g.get("id") or "")
        pid = str(g.get("profile_id") or "")
        if gid and pid:
            goal_to_prof[gid] = pid
            goals_by_prof[pid] += 1

    tasks_total_by_prof: Counter = Counter()
    tasks_done_by_prof: Counter = Counter()
    for t in dataset["tasks"]:
        pid = goal_to_prof.get(str(t.get("goal_id") or ""))
        if pid:
            tasks_total_by_prof[pid] += 1
            if str(t.get("status") or "") == "Completed":
                tasks_done_by_prof[pid] += 1

    resumes_by_prof: Counter = Counter()
    for r in dataset["resumes"]:
        if r.get("profile_id"):
            resumes_by_prof[str(r["profile_id"])] += 1

    analyses_by_prof: Counter = Counter()
    for r in dataset["resume_analyses"]:
        if r.get("profile_id"):
            analyses_by_prof[str(r["profile_id"])] += 1

    apps_total_by_prof: Counter = Counter()
    apps_interview_by_prof: Counter = Counter()
    apps_offer_by_prof: Counter = Counter()
    for a in dataset["applications"]:
        pid = str(a.get("profile_id") or "")
        if not pid:
            continue
        apps_total_by_prof[pid] += 1
        st = str(a.get("status") or "Saved")
        if st == "Interview":
            apps_interview_by_prof[pid] += 1
        elif st == "Offer":
            apps_offer_by_prof[pid] += 1

    interviews_done_by_prof: Counter = Counter()
    for s in dataset["interviews"]:
        pid = str(s.get("profile_id") or "")
        if pid and str(s.get("status") or "") == "Completed":
            interviews_done_by_prof[pid] += 1

    ach_by_prof: Counter = Counter()
    for a in dataset["achievements"]:
        if a.get("profile_id"):
            ach_by_prof[str(a["profile_id"])] += 1

    summaries: List[AdminStudentSummary] = []
    for prof in dataset["profiles"]:
        pid = str(prof["id"])
        t_total = tasks_total_by_prof[pid]
        t_done = tasks_done_by_prof[pid]
        t_pct = round((t_done / t_total) * 100) if t_total > 0 else 0
        grad_raw = prof.get("graduation_year")
        grad_year = int(grad_raw) if isinstance(grad_raw, int) else None

        summaries.append(
            AdminStudentSummary(
                profile_id=pid,
                full_name=(prof.get("full_name") or "").strip() or "Unnamed Student",
                course=prof.get("course"),
                specialization=prof.get("specialization"),
                graduation_year=grad_year,
                target_role=prof.get("target_role"),
                profile_completion_pct=_compute_profile_completion_pct(prof),
                skills_count=skills_by_prof[pid],
                career_goals_count=goals_by_prof[pid],
                roadmap_tasks_total=t_total,
                roadmap_tasks_completed=t_done,
                roadmap_progress_pct=t_pct,
                resumes_count=resumes_by_prof[pid],
                resume_analyses_count=analyses_by_prof[pid],
                applications_count=apps_total_by_prof[pid],
                interviews_stage_count=apps_interview_by_prof[pid],
                offers_count=apps_offer_by_prof[pid],
                completed_mock_interviews=interviews_done_by_prof[pid],
                achievements_unlocked=ach_by_prof[pid],
                created_at=prof.get("created_at"),
            )
        )

    summaries.sort(key=lambda s: str(s.created_at or ""), reverse=True)
    return summaries


def get_admin_overview() -> AdminOverviewData:
    """Return institutional read-only KPIs aggregated from shared student tables."""
    dataset = _load_shared_dataset()
    summaries = _build_student_summaries(dataset)
    total_students = len(summaries)

    profiles_completed = sum(1 for s in summaries if s.profile_completion_pct == 100)
    avg_completion = (
        round(sum(s.profile_completion_pct for s in summaries) / total_students)
        if total_students > 0
        else 0
    )
    students_with_skills = sum(1 for s in summaries if s.skills_count > 0)
    students_with_resumes = sum(
        1 for s in summaries if (s.resumes_count > 0 or s.resume_analyses_count > 0)
    )

    total_tasks = sum(s.roadmap_tasks_total for s in summaries)
    done_tasks = sum(s.roadmap_tasks_completed for s in summaries)
    overall_roadmap_pct = round((done_tasks / total_tasks) * 100) if total_tasks > 0 else 0

    apps = dataset["applications"]
    submitted_apps = sum(
        1 for a in apps if str(a.get("status") or "Saved") in SUBMITTED_APP_STATUSES
    )
    interviews_count = sum(1 for a in apps if str(a.get("status") or "") == "Interview")
    offers_count = sum(1 for a in apps if str(a.get("status") or "") == "Offer")

    return AdminOverviewData(
        total_students=total_students,
        profiles_completed=profiles_completed,
        average_profile_completion_pct=avg_completion,
        students_with_skills=students_with_skills,
        students_with_resumes=students_with_resumes,
        total_career_goals=len(dataset["goals"]),
        total_roadmap_tasks=total_tasks,
        completed_roadmap_tasks=done_tasks,
        overall_roadmap_progress_pct=overall_roadmap_pct,
        total_applications=len(apps),
        submitted_applications=submitted_apps,
        interviews_count=interviews_count,
        offers_count=offers_count,
        completed_mock_interviews=sum(s.completed_mock_interviews for s in summaries),
        total_achievements_unlocked=len(dataset["achievements"]),
    )


def list_admin_students(
    search: Optional[str] = None,
    course: Optional[str] = None,
    graduation_year: Optional[int] = None,
    readiness: ReadinessFilter = "all",
    page: int = 1,
    page_size: int = 20,
) -> AdminStudentListData:
    """Return a filtered, paginated directory of students from shared tables."""
    dataset = _load_shared_dataset()
    all_summaries = _build_student_summaries(dataset)

    available_courses = sorted(
        {s.course.strip() for s in all_summaries if isinstance(s.course, str) and s.course.strip()}
    )
    available_years = sorted(
        {s.graduation_year for s in all_summaries if s.graduation_year is not None}
    )

    filtered = all_summaries
    if search and search.strip():
        needle = search.strip().lower()
        filtered = [
            s
            for s in filtered
            if needle in s.full_name.lower()
            or needle in (s.course or "").lower()
            or needle in (s.specialization or "").lower()
            or needle in (s.target_role or "").lower()
        ]

    if course and course.strip():
        target_course = course.strip().lower()
        filtered = [s for s in filtered if (s.course or "").strip().lower() == target_course]

    if graduation_year is not None:
        filtered = [s for s in filtered if s.graduation_year == graduation_year]

    if readiness == "complete":
        filtered = [s for s in filtered if s.profile_completion_pct == 100]
    elif readiness == "incomplete":
        filtered = [s for s in filtered if s.profile_completion_pct < 100]

    total = len(filtered)
    safe_size = max(1, min(page_size, 50))
    total_pages = math.ceil(total / safe_size) if total > 0 else 0
    safe_page = max(1, min(page, max(1, total_pages))) if total_pages > 0 else 1
    start_idx = (safe_page - 1) * safe_size
    page_items = filtered[start_idx : start_idx + safe_size]

    return AdminStudentListData(
        items=page_items,
        total=total,
        page=safe_page,
        page_size=safe_size,
        total_pages=total_pages,
        available_courses=available_courses,
        available_graduation_years=available_years,
    )


def get_admin_student_detail(profile_id: str) -> AdminStudentDetailData:
    """Return authorized read-only student readiness details for one profile_id (404 if absent)."""
    prof_resp = (
        supabase.table("student_profiles")
        .select(
            "id, full_name, course, specialization, graduation_year, target_role, interests, created_at"
        )
        .eq("id", profile_id)
        .limit(1)
        .execute()
    )
    if not prof_resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found.",
        )
    prof = prof_resp.data[0]
    pid = str(prof["id"])

    def _query_by_profile(table: str, cols: str) -> List[Dict[str, Any]]:
        try:
            r = supabase.table(table).select(cols).eq("profile_id", pid).execute()
            return r.data or []
        except Exception as exc:
            logger.warning("admin_detail_table_skipped table=%s exc=%s", table, type(exc).__name__)
            return []

    skills_rows = _query_by_profile("student_skills", "skill_name, category, proficiency")
    goals_rows = _query_by_profile(
        "career_goals", "id, target_role, industry, target_date, priority, status"
    )
    resumes_rows = _query_by_profile(
        "resumes",
        "id, title, template, source_type, storage_path, file_name, created_at, updated_at",
    )
    analyses_rows = _query_by_profile(
        "resume_analyses",
        "id, file_name, storage_path, target_role, created_at",
    )
    apps_rows = _query_by_profile(
        "student_applications",
        "id, title, company, opportunity_type, status, applied_date, deadline_date",
    )
    interviews_rows = _query_by_profile(
        "interview_sessions",
        "id, target_role, interview_type, difficulty, persona, status, answered_questions, total_questions, created_at",
    )
    ach_rows = _query_by_profile(
        "student_achievements", "achievement_key, category, unlocked_at"
    )

    goal_ids = [str(g["id"]) for g in goals_rows if g.get("id")]
    tasks_by_goal: Dict[str, List[str]] = defaultdict(list)
    if goal_ids:
        try:
            t_resp = (
                supabase.table("roadmap_tasks")
                .select("goal_id, status")
                .in_("goal_id", goal_ids)
                .execute()
            )
            for t in t_resp.data or []:
                tasks_by_goal[str(t.get("goal_id") or "")].append(
                    str(t.get("status") or "Not Started")
                )
        except Exception as exc:
            logger.warning("admin_detail_tasks_skipped exc=%s", type(exc).__name__)

    goal_items: List[AdminStudentGoalItem] = []
    total_tasks = 0
    done_tasks = 0
    for g in goals_rows:
        gid = str(g["id"])
        g_tasks = tasks_by_goal.get(gid, [])
        g_total = len(g_tasks)
        g_done = sum(1 for ts in g_tasks if ts == "Completed")
        total_tasks += g_total
        done_tasks += g_done
        goal_items.append(
            AdminStudentGoalItem(
                id=gid,
                target_role=str(g.get("target_role") or ""),
                industry=g.get("industry"),
                target_date=g.get("target_date"),
                priority=str(g.get("priority") or "Medium"),
                status=str(g.get("status") or "Not Started"),
                tasks_total=g_total,
                tasks_completed=g_done,
                progress_pct=round((g_done / g_total) * 100) if g_total > 0 else 0,
            )
        )

    grad_raw = prof.get("graduation_year")
    grad_year = int(grad_raw) if isinstance(grad_raw, int) else None
    raw_interests = prof.get("interests")
    interests = (
        [str(i).strip() for i in raw_interests if str(i).strip()]
        if isinstance(raw_interests, list)
        else []
    )

    summary = AdminStudentSummary(
        profile_id=pid,
        full_name=(prof.get("full_name") or "").strip() or "Unnamed Student",
        course=prof.get("course"),
        specialization=prof.get("specialization"),
        graduation_year=grad_year,
        target_role=prof.get("target_role"),
        profile_completion_pct=_compute_profile_completion_pct(prof),
        skills_count=len(skills_rows),
        career_goals_count=len(goals_rows),
        roadmap_tasks_total=total_tasks,
        roadmap_tasks_completed=done_tasks,
        roadmap_progress_pct=round((done_tasks / total_tasks) * 100) if total_tasks > 0 else 0,
        resumes_count=len(resumes_rows),
        resume_analyses_count=len(analyses_rows),
        applications_count=len(apps_rows),
        interviews_stage_count=sum(
            1 for a in apps_rows if str(a.get("status") or "") == "Interview"
        ),
        offers_count=sum(1 for a in apps_rows if str(a.get("status") or "") == "Offer"),
        completed_mock_interviews=sum(
            1 for s in interviews_rows if str(s.get("status") or "") == "Completed"
        ),
        achievements_unlocked=len(ach_rows),
        created_at=prof.get("created_at"),
    )

    combined_resumes: List[AdminStudentResumeItem] = [
        AdminStudentResumeItem(
            id=str(r["id"]),
            record_kind="resume",
            title=str(r.get("title") or r.get("file_name") or "Untitled Resume"),
            file_name=r.get("file_name"),
            template=str(r.get("template") or "classic"),
            source_type=str(r.get("source_type") or "builder"),
            has_pdf=bool(r.get("storage_path")) or str(r.get("source_type") or "builder") == "builder",
            created_at=r.get("created_at"),
            updated_at=r.get("updated_at"),
        )
        for r in resumes_rows
        if r.get("id")
    ]
    for a in analyses_rows:
        if not a.get("id"):
            continue
        file_name = str(a.get("file_name") or "Uploaded Resume.pdf")
        combined_resumes.append(
            AdminStudentResumeItem(
                id=str(a["id"]),
                record_kind="uploaded_pdf",
                title=file_name,
                file_name=file_name,
                template=None,
                source_type="upload",
                target_role=a.get("target_role"),
                has_pdf=bool(a.get("storage_path")),
                created_at=a.get("created_at"),
                updated_at=a.get("created_at"),
            )
        )

    return AdminStudentDetailData(
        summary=summary,
        interests=interests,
        skills=[
            AdminStudentSkillItem(
                skill_name=str(s.get("skill_name") or ""),
                category=str(s.get("category") or "Technical"),
                proficiency=str(s.get("proficiency") or "Beginner"),
            )
            for s in skills_rows
            if s.get("skill_name")
        ],
        career_goals=goal_items,
        resumes=combined_resumes,
        applications=[
            AdminStudentApplicationItem(
                id=str(a["id"]),
                title=str(a.get("title") or ""),
                company=a.get("company"),
                opportunity_type=a.get("opportunity_type"),
                status=str(a.get("status") or "Saved"),
                applied_date=a.get("applied_date"),
                deadline_date=a.get("deadline_date"),
            )
            for a in apps_rows
            if a.get("id")
        ],
        mock_interviews=[
            AdminStudentInterviewItem(
                id=str(s["id"]),
                target_role=str(s.get("target_role") or ""),
                interview_type=str(s.get("interview_type") or "Mixed"),
                difficulty=str(s.get("difficulty") or "Intermediate"),
                persona=str(s.get("persona") or "Technical Lead"),
                status=str(s.get("status") or "In Progress"),
                answered_questions=int(s.get("answered_questions") or 0),
                total_questions=int(s.get("total_questions") or 0),
                created_at=s.get("created_at"),
            )
            for s in interviews_rows
            if s.get("id")
        ],
        achievements=[
            AdminStudentAchievementItem(
                achievement_key=str(a.get("achievement_key") or ""),
                category=str(a.get("category") or "Profile"),
                unlocked_at=a.get("unlocked_at"),
            )
            for a in ach_rows
            if a.get("achievement_key")
        ],
    )


def get_admin_placements() -> AdminPlacementsData:
    """Return read-only institutional placement funnel, cohort breakdown, and top skills."""
    dataset = _load_shared_dataset()
    summaries = _build_student_summaries(dataset)

    status_counts: Counter = Counter()
    applicants: Set[str] = set()
    interview_students: Set[str] = set()
    offer_students: Set[str] = set()

    for app in dataset["applications"]:
        pid = str(app.get("profile_id") or "")
        st = str(app.get("status") or "Saved")
        status_counts[st] += 1
        if pid:
            if st in SUBMITTED_APP_STATUSES:
                applicants.add(pid)
            if st == "Interview":
                interview_students.add(pid)
            if st == "Offer":
                offer_students.add(pid)

    funnel = AdminPlacementFunnel(
        total_applications=len(dataset["applications"]),
        saved=status_counts["Saved"],
        applied=status_counts["Applied"],
        interview=status_counts["Interview"],
        offer=status_counts["Offer"],
        rejected=status_counts["Rejected"],
        withdrawn=status_counts["Withdrawn"],
        unique_applicants=len(applicants),
        students_with_interviews=len(interview_students),
        students_with_offers=len(offer_students),
    )

    # Cohort breakdown grouped by (course, graduation_year)
    cohort_buckets: Dict[Tuple[str, Optional[int]], List[AdminStudentSummary]] = defaultdict(list)
    for s in summaries:
        course_label = (s.course or "").strip() or "Unspecified Course"
        cohort_buckets[(course_label, s.graduation_year)].append(s)

    cohorts: List[AdminPlacementCohortItem] = []
    for (course_label, grad_year), members in sorted(
        cohort_buckets.items(),
        key=lambda item: (item[0][1] or 9999, item[0][0].lower()),
    ):
        count = len(members)
        cohorts.append(
            AdminPlacementCohortItem(
                course=course_label,
                graduation_year=grad_year,
                student_count=count,
                avg_profile_completion_pct=round(
                    sum(m.profile_completion_pct for m in members) / count
                )
                if count > 0
                else 0,
                students_with_resume=sum(
                    1 for m in members if (m.resumes_count > 0 or m.resume_analyses_count > 0)
                ),
                applications_count=sum(m.applications_count for m in members),
                interviews_count=sum(m.interviews_stage_count for m in members),
                offers_count=sum(m.offers_count for m in members),
            )
        )

    # Top skills counted by distinct students (case-insensitive normalization)
    skill_students: Dict[str, Set[str]] = defaultdict(set)
    skill_display: Dict[str, str] = {}
    for row in dataset["skills"]:
        raw_name = str(row.get("skill_name") or "").strip()
        pid = str(row.get("profile_id") or "")
        if not raw_name or not pid:
            continue
        key = raw_name.lower()
        skill_display.setdefault(key, raw_name)
        skill_students[key].add(pid)

    top_skills = [
        AdminTopSkillItem(skill_name=skill_display[k], student_count=len(pids))
        for k, pids in sorted(
            skill_students.items(),
            key=lambda item: (-len(item[1]), skill_display[item[0]].lower()),
        )[:12]
    ]

    return AdminPlacementsData(
        funnel=funnel,
        cohorts=cohorts,
        top_skills=top_skills,
    )


def _safe_pdf_filename(raw_name: Optional[str], fallback: str = "student_resume.pdf") -> str:
    base = (raw_name or "").split("/")[-1].split("\\")[-1].strip() or fallback
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._") or "student_resume"
    if not cleaned.lower().endswith(".pdf"):
        cleaned = f"{cleaned}.pdf"
    return cleaned[:100]


def _download_private_resume_pdf(storage_path: str) -> bytes:
    """Download a student's PDF from the private Supabase Storage bucket."""
    try:
        data = supabase.storage.from_(RESUME_STORAGE_BUCKET).download(storage_path)
    except Exception as exc:
        logger.warning(
            "admin_resume_storage_download_failed exc=%s",
            type(exc).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to retrieve resume PDF from private storage.",
        ) from exc

    if not isinstance(data, (bytes, bytearray)) or not bytes(data).startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Stored file is not a valid PDF document.",
        )
    return bytes(data)


def get_admin_student_resume_pdf(
    profile_id: str,
    record_id: str,
    record_kind: str = "uploaded_pdf",
) -> Tuple[bytes, str]:
    """Retrieve a student's resume PDF after verifying the record belongs to profile_id."""
    prof_resp = (
        supabase.table("student_profiles")
        .select("id")
        .eq("id", profile_id)
        .limit(1)
        .execute()
    )
    if not prof_resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Student profile not found.",
        )

    if record_kind == "uploaded_pdf":
        resp = (
            supabase.table("resume_analyses")
            .select("id, profile_id, file_name, storage_path")
            .eq("id", record_id)
            .eq("profile_id", profile_id)
            .limit(1)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Uploaded resume not found for this student.",
            )
        row = resp.data[0]
        if str(row.get("profile_id") or "") != profile_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Uploaded resume not found for this student.",
            )
        storage_path = str(row.get("storage_path") or "").strip()
        if not storage_path:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No stored PDF file is available for this resume record.",
            )
        pdf_bytes = _download_private_resume_pdf(storage_path)
        filename = _safe_pdf_filename(row.get("file_name"))
        return pdf_bytes, filename

    if record_kind == "resume":
        resp = (
            supabase.table("resumes")
            .select("id, profile_id, title, template, content, source_type, storage_path, file_name")
            .eq("id", record_id)
            .eq("profile_id", profile_id)
            .limit(1)
            .execute()
        )
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resume not found for this student.",
            )
        row = resp.data[0]
        if str(row.get("profile_id") or "") != profile_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Resume not found for this student.",
            )
        storage_path = str(row.get("storage_path") or "").strip()
        if storage_path:
            pdf_bytes = _download_private_resume_pdf(storage_path)
            filename = _safe_pdf_filename(row.get("file_name") or row.get("title"))
            return pdf_bytes, filename

        # Builder resume: render ATS-friendly PDF from the student's saved resume content
        raw_content = row.get("content") or {}
        content = ResumeContent.model_validate(raw_content)
        title = str(row.get("title") or "Student_Resume")
        template = str(row.get("template") or "classic")
        pdf_bytes = render_resume_pdf(title=title, template=template, content=content)
        filename = _safe_pdf_filename(title)
        return pdf_bytes, filename

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid resume record kind.",
    )


def get_admin_student_resume_pdf_meta(
    profile_id: str,
    record_id: str,
    record_kind: str = "uploaded_pdf",
) -> Dict[str, Any]:
    """Return page count and safe filename for an authorized student resume PDF."""
    pdf_bytes, filename = get_admin_student_resume_pdf(
        profile_id=profile_id,
        record_id=record_id,
        record_kind=record_kind,
    )
    try:
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            page_count = max(1, doc.page_count)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to inspect PDF pages.",
        ) from exc

    return {
        "filename": filename,
        "page_count": page_count,
    }


def render_admin_student_resume_page_png(
    profile_id: str,
    record_id: str,
    page_number: int,
    record_kind: str = "uploaded_pdf",
    zoom: float = 1.25,
) -> bytes:
    """Render one page (1-indexed) of an authorized student resume PDF to PNG."""
    pdf_bytes, _filename = get_admin_student_resume_pdf(
        profile_id=profile_id,
        record_id=record_id,
        record_kind=record_kind,
    )
    clamped_zoom = max(0.5, min(float(zoom), 2.5))
    try:
        with pymupdf.open(stream=pdf_bytes, filetype="pdf") as doc:
            if page_number < 1 or page_number > doc.page_count:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Requested page {page_number} is out of range (1-{doc.page_count}).",
                )
            page = doc[page_number - 1]
            # Render at 1.5x base DPI * zoom for crisp readability
            scale = 1.5 * clamped_zoom
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
            return pix.tobytes("png")
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to render PDF page preview.",
        ) from exc
