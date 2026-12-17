"""Deterministic server-side Student Achievements evaluation and sync service."""

from dataclasses import dataclass
from datetime import datetime, timezone
import logging
from typing import Any, Callable, Dict, List, Optional, Tuple

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.achievements import (
    AchievementCategory,
    AchievementItem,
    AchievementsPayload,
    AchievementSummary,
)
from app.services.notification_service import create_notification_safe

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AchievementDefinition:
    """Server-side definition for a deterministic student achievement."""

    key: str
    title: str
    description: str
    category: AchievementCategory
    target_value: int
    evaluator: Callable[[Dict[str, int]], int]


def _count_profile_completed_fields(profile_row: Optional[Dict[str, Any]]) -> int:
    if not profile_row:
        return 0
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
    return completed


ACHIEVEMENT_CATALOG: Tuple[AchievementDefinition, ...] = (
    # Profile
    AchievementDefinition(
        key="profile_complete",
        title="Profile Complete",
        description="Complete all 6 core fields in your Student Profile.",
        category="Profile",
        target_value=6,
        evaluator=lambda m: m["profile_fields_completed"],
    ),
    # Skills
    AchievementDefinition(
        key="first_skill",
        title="First Skill Added",
        description="Add your first skill in My Skills.",
        category="Skills",
        target_value=1,
        evaluator=lambda m: m["skills_count"],
    ),
    AchievementDefinition(
        key="five_skills",
        title="Skill Builder",
        description="Build a portfolio of at least 5 skills.",
        category="Skills",
        target_value=5,
        evaluator=lambda m: m["skills_count"],
    ),
    AchievementDefinition(
        key="all_skill_categories",
        title="Well-Rounded Skillset",
        description="Add skills across all 3 categories: Technical, Soft Skills, and Tools & Technologies.",
        category="Skills",
        target_value=3,
        evaluator=lambda m: m["skill_categories_count"],
    ),
    AchievementDefinition(
        key="advanced_skill",
        title="Advanced Mastery",
        description="Reach Advanced proficiency in at least one skill.",
        category="Skills",
        target_value=1,
        evaluator=lambda m: m["advanced_skills_count"],
    ),
    # Career Goals & Roadmap
    AchievementDefinition(
        key="first_career_goal",
        title="Goal Setter",
        description="Create your first career goal in Learning Roadmap.",
        category="Roadmap",
        target_value=1,
        evaluator=lambda m: m["career_goals_count"],
    ),
    AchievementDefinition(
        key="first_roadmap_task",
        title="First Milestone Done",
        description="Complete your first learning roadmap task.",
        category="Roadmap",
        target_value=1,
        evaluator=lambda m: m["completed_tasks_count"],
    ),
    AchievementDefinition(
        key="five_roadmap_tasks",
        title="Consistent Learner",
        description="Complete 5 learning roadmap tasks.",
        category="Roadmap",
        target_value=5,
        evaluator=lambda m: m["completed_tasks_count"],
    ),
    AchievementDefinition(
        key="goal_achieved",
        title="Goal Achieved",
        description="Complete a career goal (marked Completed or 100% of its tasks completed).",
        category="Roadmap",
        target_value=1,
        evaluator=lambda m: m["achieved_goals_count"],
    ),
    # Resume
    AchievementDefinition(
        key="resume_uploaded",
        title="Resume Ready",
        description="Create or upload your first resume in Resume Builder & Analyzer.",
        category="Resume",
        target_value=1,
        evaluator=lambda m: m["resumes_count"],
    ),
    AchievementDefinition(
        key="resume_analyzed",
        title="Resume Reviewed",
        description="Save your first PDF resume analysis report.",
        category="Resume",
        target_value=1,
        evaluator=lambda m: m["resume_analyses_count"],
    ),
    # Applications
    AchievementDefinition(
        key="first_opportunity_saved",
        title="Opportunity Explorer",
        description="Save or track your first job or internship in Application Tracker.",
        category="Applications",
        target_value=1,
        evaluator=lambda m: m["applications_total"],
    ),
    AchievementDefinition(
        key="application_submitted",
        title="Active Applicant",
        description="Submit at least one job or internship application.",
        category="Applications",
        target_value=1,
        evaluator=lambda m: m["applications_submitted"],
    ),
    AchievementDefinition(
        key="interview_stage_reached",
        title="Interview Stage",
        description="Advance an application to the Interview stage.",
        category="Applications",
        target_value=1,
        evaluator=lambda m: m["applications_interview"],
    ),
    AchievementDefinition(
        key="offer_received",
        title="Offer Received",
        description="Record an Offer status in your Application Tracker.",
        category="Applications",
        target_value=1,
        evaluator=lambda m: m["applications_offer"],
    ),
    # Mock Interviews
    AchievementDefinition(
        key="first_mock_interview",
        title="Interview Ready",
        description="Complete your first AI Mock Interview session.",
        category="Interviews",
        target_value=1,
        evaluator=lambda m: m["completed_interviews_count"],
    ),
    AchievementDefinition(
        key="three_mock_interviews",
        title="Practice Pro",
        description="Complete 3 Mock Interview sessions.",
        category="Interviews",
        target_value=3,
        evaluator=lambda m: m["completed_interviews_count"],
    ),
    AchievementDefinition(
        key="multi_format_interviews",
        title="Versatile Candidate",
        description="Complete Mock Interviews across at least 2 different interview types.",
        category="Interviews",
        target_value=2,
        evaluator=lambda m: m["completed_interview_types_count"],
    ),
)


def _is_missing_table_error(exc: Exception) -> bool:
    message = str(exc)
    return (
        "PGRST205" in message
        or "Could not find the table" in message
        or ("relation" in message and "does not exist" in message)
    )


def _is_duplicate_error(exc: Exception) -> bool:
    message = str(exc).lower()
    return "23505" in message or "duplicate key" in message or "unique constraint" in message


def _handle_db_error(exc: Exception, action: str) -> None:
    if isinstance(exc, HTTPException):
        raise exc
    if _is_missing_table_error(exc):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Achievements & Notifications tables (public.student_achievements, "
                "public.student_notifications) are not set up yet. Please run "
                "backend/sql/achievements_notifications_tables.sql in the Supabase SQL Editor."
            ),
        ) from exc
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Failed to {action}.",
    ) from exc


def _empty_metrics() -> Dict[str, int]:
    return {
        "profile_fields_completed": 0,
        "skills_count": 0,
        "skill_categories_count": 0,
        "advanced_skills_count": 0,
        "career_goals_count": 0,
        "completed_tasks_count": 0,
        "achieved_goals_count": 0,
        "resumes_count": 0,
        "resume_analyses_count": 0,
        "applications_total": 0,
        "applications_submitted": 0,
        "applications_interview": 0,
        "applications_offer": 0,
        "completed_interviews_count": 0,
        "completed_interview_types_count": 0,
    }


def _collect_student_metrics(
    profile_row: Dict[str, Any],
) -> Dict[str, int]:
    """Read real activity counts from existing Supabase tables for one owned profile."""
    profile_id = str(profile_row["id"])
    metrics = _empty_metrics()
    metrics["profile_fields_completed"] = _count_profile_completed_fields(profile_row)

    # 1. Skills
    try:
        skills_resp = (
            supabase.table("student_skills")
            .select("category, proficiency")
            .eq("profile_id", profile_id)
            .execute()
        )
        skill_rows = skills_resp.data or []
        metrics["skills_count"] = len(skill_rows)
        valid_cats = {"Technical", "Soft Skills", "Tools & Technologies"}
        cats = {
            str(r.get("category") or "")
            for r in skill_rows
            if str(r.get("category") or "") in valid_cats
        }
        metrics["skill_categories_count"] = len(cats)
        metrics["advanced_skills_count"] = sum(
            1 for r in skill_rows if str(r.get("proficiency") or "") == "Advanced"
        )
    except Exception as exc:
        logger.warning("achievements_metrics_skills_skipped exc=%s", type(exc).__name__)

    # 2. Career Goals & Roadmap Tasks
    try:
        goals_resp = (
            supabase.table("career_goals")
            .select("id, status")
            .eq("profile_id", profile_id)
            .execute()
        )
        goal_rows = goals_resp.data or []
        metrics["career_goals_count"] = len(goal_rows)
        goal_ids = [str(g["id"]) for g in goal_rows if g.get("id")]

        tasks_by_goal: Dict[str, List[str]] = {gid: [] for gid in goal_ids}
        if goal_ids:
            tasks_resp = (
                supabase.table("roadmap_tasks")
                .select("goal_id, status")
                .in_("goal_id", goal_ids)
                .execute()
            )
            for t in tasks_resp.data or []:
                gid = str(t.get("goal_id") or "")
                t_status = str(t.get("status") or "Not Started")
                if gid in tasks_by_goal:
                    tasks_by_goal[gid].append(t_status)
                if t_status == "Completed":
                    metrics["completed_tasks_count"] += 1

        achieved = 0
        for g in goal_rows:
            gid = str(g["id"])
            g_status = str(g.get("status") or "")
            g_tasks = tasks_by_goal.get(gid, [])
            if g_status == "Completed" or (
                len(g_tasks) > 0 and all(ts == "Completed" for ts in g_tasks)
            ):
                achieved += 1
        metrics["achieved_goals_count"] = achieved
    except Exception as exc:
        logger.warning("achievements_metrics_goals_skipped exc=%s", type(exc).__name__)

    # 3. Resumes & Resume Analyses
    resumes_total = 0
    analyses_total = 0
    try:
        res_resp = (
            supabase.table("resumes")
            .select("id")
            .eq("profile_id", profile_id)
            .execute()
        )
        resumes_total = len(res_resp.data or [])
    except Exception as exc:
        logger.warning("achievements_metrics_resumes_skipped exc=%s", type(exc).__name__)

    try:
        an_resp = (
            supabase.table("resume_analyses")
            .select("id")
            .eq("profile_id", profile_id)
            .execute()
        )
        analyses_total = len(an_resp.data or [])
    except Exception as exc:
        logger.warning("achievements_metrics_analyses_skipped exc=%s", type(exc).__name__)

    metrics["resumes_count"] = max(resumes_total, analyses_total)
    metrics["resume_analyses_count"] = analyses_total

    # 4. Applications
    try:
        apps_resp = (
            supabase.table("student_applications")
            .select("status")
            .eq("profile_id", profile_id)
            .execute()
        )
        app_rows = apps_resp.data or []
        metrics["applications_total"] = len(app_rows)
        metrics["applications_submitted"] = sum(
            1
            for r in app_rows
            if str(r.get("status") or "Saved")
            in {"Applied", "Interview", "Offer", "Rejected", "Withdrawn"}
        )
        metrics["applications_interview"] = sum(
            1
            for r in app_rows
            if str(r.get("status") or "") in {"Interview", "Offer"}
        )
        metrics["applications_offer"] = sum(
            1 for r in app_rows if str(r.get("status") or "") == "Offer"
        )
    except Exception as exc:
        logger.warning("achievements_metrics_apps_skipped exc=%s", type(exc).__name__)

    # 5. Mock Interviews
    try:
        int_resp = (
            supabase.table("interview_sessions")
            .select("status, interview_type")
            .eq("profile_id", profile_id)
            .execute()
        )
        completed_sessions = [
            r
            for r in (int_resp.data or [])
            if str(r.get("status") or "") == "Completed"
        ]
        metrics["completed_interviews_count"] = len(completed_sessions)
        distinct_types = {
            str(r.get("interview_type") or "").strip()
            for r in completed_sessions
            if str(r.get("interview_type") or "").strip()
        }
        metrics["completed_interview_types_count"] = len(distinct_types)
    except Exception as exc:
        logger.warning("achievements_metrics_interviews_skipped exc=%s", type(exc).__name__)

    return metrics


def _build_payload_from_items(items: List[AchievementItem]) -> AchievementsPayload:
    unlocked = [i for i in items if i.unlocked]
    in_progress = [i for i in items if not i.unlocked]
    total = len(items)
    unlocked_count = len(unlocked)
    newly_count = sum(1 for i in unlocked if i.newly_unlocked)
    pct = round((unlocked_count / total) * 100) if total > 0 else 0
    return AchievementsPayload(
        summary=AchievementSummary(
            total_count=total,
            unlocked_count=unlocked_count,
            in_progress_count=len(in_progress),
            completion_percent=pct,
            newly_unlocked_count=newly_count,
        ),
        unlocked=unlocked,
        in_progress=in_progress,
        all_achievements=items,
    )


def get_my_achievements(current_user: AuthenticatedUser) -> AchievementsPayload:
    """Deterministically evaluate, persist newly earned milestones, and return student achievements."""
    try:
        prof_resp = (
            supabase.table("student_profiles")
            .select("id, full_name, course, specialization, graduation_year, target_role, interests")
            .eq("user_id", current_user.id)
            .order("created_at", desc=True)
            .limit(1)
            .execute()
        )

        # Student has no profile yet: return all milestones cleanly as in-progress (0 unlocked)
        if not prof_resp.data:
            zero_items = [
                AchievementItem(
                    achievement_key=defn.key,
                    title=defn.title,
                    description=defn.description,
                    category=defn.category,
                    unlocked=False,
                    unlocked_at=None,
                    current_value=0,
                    target_value=defn.target_value,
                    progress_percent=0,
                    newly_unlocked=False,
                    metadata=None,
                )
                for defn in ACHIEVEMENT_CATALOG
            ]
            return _build_payload_from_items(zero_items)

        profile_row = prof_resp.data[0]
        profile_id = str(profile_row["id"])

        # Fetch already-persisted unlocks (also verifies student_achievements table exists)
        existing_resp = (
            supabase.table("student_achievements")
            .select("achievement_key, unlocked_at, metadata")
            .eq("profile_id", profile_id)
            .execute()
        )
        existing_by_key: Dict[str, Dict[str, Any]] = {
            str(r["achievement_key"]): r
            for r in (existing_resp.data or [])
            if r.get("achievement_key")
        }

        metrics = _collect_student_metrics(profile_row)
        items: List[AchievementItem] = []

        for defn in ACHIEVEMENT_CATALOG:
            raw_val = max(0, int(defn.evaluator(metrics)))
            clamped = min(raw_val, defn.target_value)
            progress_pct = (
                round((clamped / defn.target_value) * 100)
                if defn.target_value > 0
                else 100
            )
            meets_rule = raw_val >= defn.target_value
            existing_record = existing_by_key.get(defn.key)

            unlocked = existing_record is not None or meets_rule
            unlocked_at: Optional[str] = (
                existing_record.get("unlocked_at") if existing_record else None
            )
            metadata: Optional[Dict[str, Any]] = (
                existing_record.get("metadata") if existing_record else None
            )
            newly_unlocked = False

            if meets_rule and existing_record is None:
                now_iso = datetime.now(timezone.utc).isoformat()
                evidence = {
                    "current_value": raw_val,
                    "target_value": defn.target_value,
                }
                try:
                    ins = (
                        supabase.table("student_achievements")
                        .insert(
                            {
                                "profile_id": profile_id,
                                "achievement_key": defn.key,
                                "category": defn.category,
                                "unlocked_at": now_iso,
                                "metadata": evidence,
                            }
                        )
                        .execute()
                    )
                    if ins.data:
                        unlocked_at = ins.data[0].get("unlocked_at") or now_iso
                        metadata = ins.data[0].get("metadata") or evidence
                    else:
                        unlocked_at = now_iso
                        metadata = evidence
                    newly_unlocked = True

                    # Non-critical notification when a brand-new achievement unlocks
                    create_notification_safe(
                        profile_id=profile_id,
                        notification_type="achievement",
                        title=f"Achievement Unlocked: {defn.title}",
                        message=defn.description,
                        action_url="/achievements",
                        dedupe_key=f"achievement:{defn.key}",
                    )
                except Exception as exc:
                    if _is_duplicate_error(exc):
                        # Concurrent request already unlocked this milestone
                        unlocked_at = now_iso
                        metadata = evidence
                    else:
                        raise

            items.append(
                AchievementItem(
                    achievement_key=defn.key,
                    title=defn.title,
                    description=defn.description,
                    category=defn.category,
                    unlocked=unlocked,
                    unlocked_at=unlocked_at,
                    current_value=defn.target_value if unlocked and raw_val < defn.target_value else raw_val,
                    target_value=defn.target_value,
                    progress_percent=100 if unlocked else progress_pct,
                    newly_unlocked=newly_unlocked,
                    metadata=metadata,
                )
            )

        return _build_payload_from_items(items)
    except Exception as exc:
        _handle_db_error(exc, "load achievements")
        raise
