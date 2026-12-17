"""Business logic for authenticated Student Notifications and deadline reminders."""

from datetime import date, datetime, timezone
import logging
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.notifications import (
    NotificationData,
    NotificationListData,
    NotificationType,
    validate_internal_action_url,
)

logger = logging.getLogger(__name__)

VALID_NOTIFICATION_TYPES = {
    "achievement",
    "deadline",
    "interview",
    "application",
    "resume",
    "system",
}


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


def _get_student_profile_id(current_user: AuthenticatedUser) -> Optional[str]:
    resp = (
        supabase.table("student_profiles")
        .select("id")
        .eq("user_id", current_user.id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not resp.data:
        return None
    return str(resp.data[0]["id"])


def _to_notification_data(row: Dict[str, Any]) -> NotificationData:
    raw_type = str(row.get("notification_type") or "system")
    safe_type: NotificationType = (
        raw_type if raw_type in VALID_NOTIFICATION_TYPES else "system"
    )
    return NotificationData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        notification_type=safe_type,
        title=str(row.get("title") or ""),
        message=str(row.get("message") or ""),
        action_url=row.get("action_url"),
        dedupe_key=row.get("dedupe_key"),
        is_read=bool(row.get("is_read", False)),
        read_at=row.get("read_at"),
        created_at=row.get("created_at"),
    )


def create_notification_safe(
    profile_id: str,
    notification_type: NotificationType,
    title: str,
    message: str,
    action_url: Optional[str] = None,
    dedupe_key: Optional[str] = None,
) -> Optional[NotificationData]:
    """Create a notification safely and idempotently; never raises to callers on non-critical errors."""
    try:
        safe_url = validate_internal_action_url(action_url)
        clean_title = (title or "").strip()[:200]
        clean_message = (message or "").strip()[:1000]
        clean_dedupe = (dedupe_key or "").strip()[:160] or None
        if not profile_id or not clean_title or not clean_message:
            return None

        insert_payload: Dict[str, Any] = {
            "profile_id": profile_id,
            "notification_type": notification_type,
            "title": clean_title,
            "message": clean_message,
            "action_url": safe_url,
            "dedupe_key": clean_dedupe,
            "is_read": False,
            "read_at": None,
        }
        resp = supabase.table("student_notifications").insert(insert_payload).execute()
        if resp.data:
            return _to_notification_data(resp.data[0])
        return None
    except Exception as exc:
        if _is_duplicate_error(exc):
            return None
        logger.warning(
            "notification_create_skipped type=%s exc=%s",
            notification_type,
            type(exc).__name__,
        )
        return None


def _parse_iso_date(raw_value: Any) -> Optional[date]:
    if not raw_value:
        return None
    text = str(raw_value).strip()[:10]
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def sync_deadline_notifications(profile_id: str, today: Optional[date] = None) -> int:
    """Generate deduped deadline reminders from actual career goals and tracked applications."""
    ref_day = today or datetime.now(timezone.utc).date()
    created = 0

    # 1. Career goal target dates (due within 7 days or overdue within past 7 days)
    try:
        goals_resp = (
            supabase.table("career_goals")
            .select("id, target_role, target_date, status")
            .eq("profile_id", profile_id)
            .execute()
        )
        for goal in goals_resp.data or []:
            if str(goal.get("status") or "") == "Completed":
                continue
            target_dt = _parse_iso_date(goal.get("target_date"))
            if target_dt is None:
                continue
            days_left = (target_dt - ref_day).days
            if -7 <= days_left <= 7:
                role_label = str(goal.get("target_role") or "Career Goal").strip()
                if days_left < 0:
                    title = f"Goal target date passed: {role_label}"
                    msg = f"Your target date ({target_dt.isoformat()}) for {role_label} passed {abs(days_left)} day(s) ago. Review your roadmap progress."
                elif days_left == 0:
                    title = f"Goal target date is today: {role_label}"
                    msg = f"Today ({target_dt.isoformat()}) is your target date for {role_label}."
                else:
                    title = f"Upcoming goal deadline: {role_label}"
                    msg = f"Your target date for {role_label} is in {days_left} day(s) ({target_dt.isoformat()})."

                dedupe = f"deadline:goal:{goal['id']}:{target_dt.isoformat()}:{'overdue' if days_left < 0 else 'upcoming'}"
                if create_notification_safe(
                    profile_id=profile_id,
                    notification_type="deadline",
                    title=title,
                    message=msg,
                    action_url="/learning-roadmap",
                    dedupe_key=dedupe,
                ):
                    created += 1
    except Exception as exc:
        logger.warning("deadline_sync_goals_skipped exc=%s", type(exc).__name__)

    # 2. Application deadlines (Saved / Applied / Interview due within 7 days or overdue within 3 days)
    try:
        apps_resp = (
            supabase.table("student_applications")
            .select("id, title, company, status, deadline_date")
            .eq("profile_id", profile_id)
            .execute()
        )
        for app in apps_resp.data or []:
            app_status = str(app.get("status") or "Saved")
            if app_status not in {"Saved", "Applied", "Interview"}:
                continue
            deadline_dt = _parse_iso_date(app.get("deadline_date"))
            if deadline_dt is None:
                continue
            days_left = (deadline_dt - ref_day).days
            if -3 <= days_left <= 7:
                app_title = str(app.get("title") or "Opportunity").strip()
                company = str(app.get("company") or "").strip()
                label = f"{app_title} ({company})" if company else app_title
                if days_left < 0:
                    title = f"Application deadline passed: {app_title}"
                    msg = f"The deadline ({deadline_dt.isoformat()}) for {label} passed {abs(days_left)} day(s) ago."
                elif days_left == 0:
                    title = f"Application deadline is today: {app_title}"
                    msg = f"The deadline for {label} is today ({deadline_dt.isoformat()})."
                else:
                    title = f"Upcoming application deadline: {app_title}"
                    msg = f"The deadline for {label} is in {days_left} day(s) ({deadline_dt.isoformat()})."

                dedupe = f"deadline:app:{app['id']}:{deadline_dt.isoformat()}:{'overdue' if days_left < 0 else 'upcoming'}"
                if create_notification_safe(
                    profile_id=profile_id,
                    notification_type="deadline",
                    title=title,
                    message=msg,
                    action_url="/applications",
                    dedupe_key=dedupe,
                ):
                    created += 1
    except Exception as exc:
        logger.warning("deadline_sync_apps_skipped exc=%s", type(exc).__name__)

    return created


def list_my_notifications(
    current_user: AuthenticatedUser,
    unread_only: bool = False,
    notification_type: Optional[NotificationType] = None,
    limit: int = 50,
) -> NotificationListData:
    """List owned notifications with unread count, syncing real deadline reminders first."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return NotificationListData(notifications=[], unread_count=0, total_count=0)

        # Non-critical deadline reminder sync
        sync_deadline_notifications(owned_profile_id)

        # 1. Calculate true total_count and unread_count across ALL owned notifications (independent of limit/filters)
        counts_resp = (
            supabase.table("student_notifications")
            .select("is_read")
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        count_rows = counts_resp.data or []
        total_count = len(count_rows)
        unread_count = sum(1 for row in count_rows if not bool(row.get("is_read", False)))

        # 2. Apply unread_only and notification_type filters BEFORE applying limit
        list_query = (
            supabase.table("student_notifications")
            .select("*")
            .eq("profile_id", owned_profile_id)
        )
        if unread_only:
            list_query = list_query.eq("is_read", False)
        if notification_type:
            list_query = list_query.eq("notification_type", notification_type)

        safe_limit = max(1, min(limit, 100))
        resp = (
            list_query.order("created_at", desc=True)
            .limit(safe_limit)
            .execute()
        )
        items = [_to_notification_data(row) for row in (resp.data or [])]

        return NotificationListData(
            notifications=items,
            unread_count=unread_count,
            total_count=total_count,
        )
    except Exception as exc:
        _handle_db_error(exc, "load notifications")
        raise


def mark_notification_read(
    current_user: AuthenticatedUser, notification_id: str
) -> NotificationData:
    """Mark a single owned notification as read; return 404 if missing or not owned."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found.",
            )

        existing = (
            supabase.table("student_notifications")
            .select("*")
            .eq("id", notification_id)
            .eq("profile_id", owned_profile_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found.",
            )

        row = existing.data[0]
        if row.get("is_read"):
            return _to_notification_data(row)

        now_iso = datetime.now(timezone.utc).isoformat()
        upd = (
            supabase.table("student_notifications")
            .update({"is_read": True, "read_at": now_iso})
            .eq("id", notification_id)
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        if upd.data:
            return _to_notification_data(upd.data[0])
        return _to_notification_data({**row, "is_read": True, "read_at": now_iso})
    except Exception as exc:
        _handle_db_error(exc, "mark notification as read")
        raise


def mark_all_notifications_read(current_user: AuthenticatedUser) -> Tuple[int, int]:
    """Mark all unread owned notifications as read and return (updated_count, unread_count)."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return 0, 0

        now_iso = datetime.now(timezone.utc).isoformat()
        upd = (
            supabase.table("student_notifications")
            .update({"is_read": True, "read_at": now_iso})
            .eq("profile_id", owned_profile_id)
            .eq("is_read", False)
            .execute()
        )
        updated_count = len(upd.data or [])
        return updated_count, 0
    except Exception as exc:
        _handle_db_error(exc, "mark all notifications as read")
        raise


def delete_notification(current_user: AuthenticatedUser, notification_id: str) -> str:
    """Delete an owned notification; return 404 if missing or not owned."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found.",
            )

        existing = (
            supabase.table("student_notifications")
            .select("id")
            .eq("id", notification_id)
            .eq("profile_id", owned_profile_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found.",
            )

        supabase.table("student_notifications").delete().eq("id", notification_id).eq(
            "profile_id", owned_profile_id
        ).execute()
        return notification_id
    except Exception as exc:
        _handle_db_error(exc, "delete notification")
        raise
