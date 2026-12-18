"""Business logic for Admin and Student Training & Event Management."""

from collections import Counter, defaultdict
import csv
from datetime import date, datetime, timezone
import io
import logging
from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.training_events import (
    AdminRegistrationItem,
    AttendanceMarkUpdate,
    RegistrationDecisionUpdate,
    StudentEventEligibility,
    StudentRegistrationItem,
    StudentTrainingEventItem,
    TrainingDashboardSummary,
    TrainingEventCreate,
    TrainingEventItem,
    TrainingEventReportItem,
    TrainingEventStatusUpdate,
    TrainingEventUpdate,
)
from app.services.admin_placement_service import _normalize_course_label
from app.services.notification_service import create_notification_safe

logger = logging.getLogger(__name__)

ACTIVE_REG_STATUSES = {"Pending", "Registered", "Approved"}
CONFIRMED_REG_STATUSES = {"Registered", "Approved"}


def _handle_training_db_error(exc: Exception, action: str) -> None:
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
                "Training & Event database tables are not set up yet. "
                "Please review and run backend/sql/training_events_tables.sql "
                "in the Supabase SQL Editor."
            ),
        ) from exc
    if "23505" in msg or "duplicate key" in msg.lower():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate registration detected for this event.",
        ) from exc
    logger.warning("training_db_error action=%s exc=%s", action, type(exc).__name__)
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=f"Failed to {action}.",
    ) from exc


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


def _evaluate_student_event_eligibility(
    student_course: Optional[str], event_row: Dict[str, Any]
) -> StudentEventEligibility:
    target_all = bool(event_row.get("target_all_students", True))
    target_courses = [
        str(c).strip()
        for c in (event_row.get("target_courses") or [])
        if str(c).strip()
    ]
    if target_all or not target_courses:
        return StudentEventEligibility(is_eligible=True, reason=None)

    clean_course = (student_course or "").strip()
    allowed = {_normalize_course_label(c) for c in target_courses}
    if not clean_course:
        return StudentEventEligibility(
            is_eligible=False,
            reason=f"Course not set in your profile (open to: {', '.join(target_courses)}).",
        )
    if _normalize_course_label(clean_course) not in allowed:
        return StudentEventEligibility(
            is_eligible=False,
            reason=f"Open to {', '.join(target_courses)} (your profile lists {clean_course}).",
        )
    return StudentEventEligibility(is_eligible=True, reason=None)


def _format_event_date_label(date_str: Any) -> str:
    try:
        d = date.fromisoformat(str(date_str)[:10])
        return d.strftime("%b %d, %Y")
    except Exception:
        return str(date_str or "")


def _notify_eligible_students_for_event(event_row: Dict[str, Any]) -> int:
    """Create deduplicated notifications for eligible students when an event is Published."""
    event_id = str(event_row.get("id") or "")
    if not event_id or str(event_row.get("status") or "") != "Published":
        return 0

    try:
        profiles = (
            supabase.table("student_profiles")
            .select("id, course")
            .execute()
            .data
            or []
        )
    except Exception as exc:
        logger.warning(
            "training_event_notify_skipped event_id=%s exc=%s",
            event_id,
            type(exc).__name__,
        )
        return 0

    title = str(event_row.get("title") or "Campus Training Event")
    category = str(event_row.get("category") or "Workshop")
    date_label = _format_event_date_label(event_row.get("event_date"))
    speaker = (event_row.get("speaker") or "").strip()
    speaker_part = f" by {speaker}" if speaker else ""
    dedupe_key = f"training_event_published:{event_id}"
    action_url = f"/training-events?event={event_id}"

    sent = 0
    for prof in profiles:
        pid = str(prof.get("id") or "")
        if not pid:
            continue
        elig = _evaluate_student_event_eligibility(prof.get("course"), event_row)
        if not elig.is_eligible:
            continue
        created = create_notification_safe(
            profile_id=pid,
            notification_type="system",
            title=f"{category}: {title}",
            message=(
                f"New training event '{title}'{speaker_part} scheduled for {date_label}. "
                "View details and register in Training & Events."
            ),
            action_url=action_url,
            dedupe_key=dedupe_key,
        )
        if created is not None:
            sent += 1
    return sent


def _serialize_event(
    row: Dict[str, Any], regs: List[Dict[str, Any]]
) -> TrainingEventItem:
    active_count = sum(
        1 for r in regs if str(r.get("registration_status") or "") in ACTIVE_REG_STATUSES
    )
    pending_count = sum(
        1 for r in regs if str(r.get("registration_status") or "") == "Pending"
    )
    present_count = sum(
        1
        for r in regs
        if str(r.get("registration_status") or "") in CONFIRMED_REG_STATUSES
        and str(r.get("attendance_status") or "") == "Present"
    )
    absent_count = sum(
        1
        for r in regs
        if str(r.get("registration_status") or "") in CONFIRMED_REG_STATUSES
        and str(r.get("attendance_status") or "") == "Absent"
    )
    marked_total = present_count + absent_count
    rate = round((present_count / marked_total) * 100) if marked_total > 0 else 0

    return TrainingEventItem(
        id=str(row["id"]),
        title=str(row.get("title") or ""),
        description=row.get("description"),
        category=str(row.get("category") or "Workshop"),
        speaker=row.get("speaker"),
        event_date=str(row.get("event_date") or ""),
        start_time=str(row.get("start_time") or "")[:5],
        end_time=str(row.get("end_time") or "")[:5],
        venue_or_link=row.get("venue_or_link"),
        is_online=bool(row.get("is_online")),
        max_capacity=int(row.get("max_capacity") or 100),
        registration_deadline=row.get("registration_deadline"),
        requires_approval=bool(row.get("requires_approval")),
        target_all_students=bool(row.get("target_all_students", True)),
        target_courses=list(row.get("target_courses") or []),
        status=str(row.get("status") or "Draft"),
        active_registrations_count=active_count,
        pending_count=pending_count,
        present_count=present_count,
        absent_count=absent_count,
        attendance_rate_pct=rate,
        created_at=row.get("created_at"),
        updated_at=row.get("updated_at"),
    )


# ---------------------------------------------------------
# Admin Functions
# ---------------------------------------------------------
def get_admin_training_dashboard() -> TrainingDashboardSummary:
    try:
        events = supabase.table("training_events").select("*").execute().data or []
        regs = (
            supabase.table("training_event_registrations")
            .select("event_id, registration_status, attendance_status")
            .execute()
            .data
            or []
        )
        today_iso = datetime.now(timezone.utc).date().isoformat()
        upcoming = sum(
            1
            for e in events
            if str(e.get("status") or "") == "Published"
            and str(e.get("event_date") or "") >= today_iso
        )
        completed = sum(
            1 for e in events if str(e.get("status") or "") == "Completed"
        )
        active_regs = sum(
            1
            for r in regs
            if str(r.get("registration_status") or "") in ACTIVE_REG_STATUSES
        )
        present = sum(
            1
            for r in regs
            if str(r.get("registration_status") or "") in CONFIRMED_REG_STATUSES
            and str(r.get("attendance_status") or "") == "Present"
        )
        absent = sum(
            1
            for r in regs
            if str(r.get("registration_status") or "") in CONFIRMED_REG_STATUSES
            and str(r.get("attendance_status") or "") == "Absent"
        )
        marked = present + absent
        rate = round((present / marked) * 100) if marked > 0 else 0

        return TrainingDashboardSummary(
            total_events=len(events),
            upcoming_events=upcoming,
            completed_events=completed,
            total_registrations=active_regs,
            total_present=present,
            total_absent=absent,
            attendance_rate_pct=rate,
        )
    except Exception as exc:
        _handle_training_db_error(exc, "load training dashboard")
        return TrainingDashboardSummary()


def list_admin_events(
    status_filter: Optional[str] = None,
    category: Optional[str] = None,
) -> List[TrainingEventItem]:
    try:
        query = supabase.table("training_events").select("*")
        if status_filter:
            query = query.eq("status", status_filter)
        if category:
            query = query.eq("category", category)
        events = query.order("event_date", desc=True).execute().data or []
        regs = (
            supabase.table("training_event_registrations")
            .select("event_id, registration_status, attendance_status")
            .execute()
            .data
            or []
        )
        regs_by_event: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in regs:
            regs_by_event[str(r.get("event_id") or "")].append(r)

        return [
            _serialize_event(e, regs_by_event.get(str(e["id"]), []))
            for e in events
            if e.get("id")
        ]
    except Exception as exc:
        _handle_training_db_error(exc, "list training events")
        return []


def create_admin_event(
    payload: TrainingEventCreate, admin_user: AuthenticatedUser
) -> TrainingEventItem:
    try:
        now_iso = datetime.now(timezone.utc).isoformat()
        insert_row = {
            "title": payload.title,
            "description": payload.description,
            "category": payload.category,
            "speaker": payload.speaker,
            "event_date": payload.event_date.isoformat(),
            "start_time": payload.start_time.strftime("%H:%M:%S"),
            "end_time": payload.end_time.strftime("%H:%M:%S"),
            "venue_or_link": payload.venue_or_link,
            "is_online": payload.is_online,
            "max_capacity": payload.max_capacity,
            "registration_deadline": (
                payload.registration_deadline.isoformat()
                if payload.registration_deadline
                else None
            ),
            "requires_approval": payload.requires_approval,
            "target_all_students": payload.target_all_students,
            "target_courses": (
                [] if payload.target_all_students else payload.target_courses
            ),
            "status": payload.status,
            "created_by": admin_user.id,
            "updated_at": now_iso,
        }
        resp = supabase.table("training_events").insert(insert_row).execute()
        if not resp.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Training event could not be created.",
            )
        row = resp.data[0]
        if str(row.get("status") or "") == "Published":
            _notify_eligible_students_for_event(row)
        return _serialize_event(row, [])
    except Exception as exc:
        _handle_training_db_error(exc, "create training event")
        raise


def update_admin_event(
    event_id: str, payload: TrainingEventUpdate
) -> TrainingEventItem:
    try:
        existing_resp = (
            supabase.table("training_events")
            .select("*")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not existing_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Training event not found.",
            )
        existing = existing_resp.data[0]

        data_dict = payload.model_dump(exclude_unset=True)
        eff_start = payload.start_time or existing.get("start_time")
        eff_end = payload.end_time or existing.get("end_time")
        if str(eff_end) <= str(eff_start):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="End time must be after start time.",
            )

        updates: Dict[str, Any] = {
            "updated_at": datetime.now(timezone.utc).isoformat()
        }
        for field in (
            "title",
            "description",
            "category",
            "speaker",
            "venue_or_link",
            "is_online",
            "max_capacity",
            "requires_approval",
            "target_all_students",
            "target_courses",
            "status",
        ):
            if field in data_dict:
                updates[field] = data_dict[field]

        if data_dict.get("target_all_students") is True:
            updates["target_courses"] = []

        if "event_date" in data_dict and data_dict["event_date"] is not None:
            updates["event_date"] = data_dict["event_date"].isoformat()
        if "start_time" in data_dict and data_dict["start_time"] is not None:
            updates["start_time"] = data_dict["start_time"].strftime("%H:%M:%S")
        if "end_time" in data_dict and data_dict["end_time"] is not None:
            updates["end_time"] = data_dict["end_time"].strftime("%H:%M:%S")
        if "registration_deadline" in data_dict:
            dl = data_dict["registration_deadline"]
            updates["registration_deadline"] = dl.isoformat() if dl else None

        upd_resp = (
            supabase.table("training_events")
            .update(updates)
            .eq("id", event_id)
            .execute()
        )
        updated_row = (upd_resp.data or [{**existing, **updates}])[0]
        if str(updated_row.get("status") or "") == "Published":
            _notify_eligible_students_for_event(updated_row)

        regs = (
            supabase.table("training_event_registrations")
            .select("event_id, registration_status, attendance_status")
            .eq("event_id", event_id)
            .execute()
            .data
            or []
        )
        return _serialize_event(updated_row, regs)
    except Exception as exc:
        _handle_training_db_error(exc, "update training event")
        raise


def update_admin_event_status(
    event_id: str, payload: TrainingEventStatusUpdate
) -> TrainingEventItem:
    return update_admin_event(event_id, TrainingEventUpdate(status=payload.status))


def _load_profile_map() -> Dict[str, Dict[str, Any]]:
    rows = (
        supabase.table("student_profiles")
        .select("id, full_name, course, specialization, graduation_year")
        .execute()
        .data
        or []
    )
    return {str(r["id"]): r for r in rows if r.get("id")}


def _serialize_admin_registration(
    reg: Dict[str, Any], profiles_by_id: Dict[str, Dict[str, Any]]
) -> AdminRegistrationItem:
    pid = str(reg.get("profile_id") or "")
    prof = profiles_by_id.get(pid, {})
    grad_raw = prof.get("graduation_year")
    return AdminRegistrationItem(
        id=str(reg["id"]),
        event_id=str(reg["event_id"]),
        profile_id=pid,
        student_name=(prof.get("full_name") or "").strip() or "Unnamed Student",
        course=prof.get("course"),
        specialization=prof.get("specialization"),
        graduation_year=int(grad_raw) if isinstance(grad_raw, int) else None,
        registration_status=str(reg.get("registration_status") or "Registered"),
        attendance_status=reg.get("attendance_status"),
        attendance_marked_at=reg.get("attendance_marked_at"),
        attendance_marked_by=(
            str(reg["attendance_marked_by"])
            if reg.get("attendance_marked_by")
            else None
        ),
        registered_at=reg.get("registered_at"),
        updated_at=reg.get("updated_at"),
    )


def list_event_registrations(
    event_id: str,
    search: Optional[str] = None,
    registration_status: Optional[str] = None,
    attendance_status: Optional[str] = None,
) -> List[AdminRegistrationItem]:
    try:
        ev = (
            supabase.table("training_events")
            .select("id")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not ev.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Training event not found.",
            )

        query = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("event_id", event_id)
        )
        if registration_status:
            query = query.eq("registration_status", registration_status)
        if attendance_status == "unmarked":
            pass
        elif attendance_status:
            query = query.eq("attendance_status", attendance_status)

        regs = query.order("registered_at", desc=True).execute().data or []
        profiles_by_id = _load_profile_map()

        items = [_serialize_admin_registration(r, profiles_by_id) for r in regs]
        if attendance_status == "unmarked":
            items = [i for i in items if i.attendance_status is None]

        if search and search.strip():
            needle = search.strip().lower()
            items = [
                i
                for i in items
                if needle in i.student_name.lower()
                or needle in (i.course or "").lower()
                or needle in (i.specialization or "").lower()
            ]
        return items
    except Exception as exc:
        _handle_training_db_error(exc, "list event registrations")
        return []


def decide_event_registration(
    registration_id: str, payload: RegistrationDecisionUpdate
) -> AdminRegistrationItem:
    try:
        reg_resp = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("id", registration_id)
            .limit(1)
            .execute()
        )
        if not reg_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Registration not found.",
            )
        reg = reg_resp.data[0]
        if str(reg.get("registration_status") or "") == "Cancelled":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot approve or reject a registration cancelled by the student.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        upd = (
            supabase.table("training_event_registrations")
            .update(
                {
                    "registration_status": payload.registration_status,
                    "updated_at": now_iso,
                }
            )
            .eq("id", registration_id)
            .execute()
        )
        updated_reg = (upd.data or [{**reg, "registration_status": payload.registration_status}])[0]

        ev_resp = (
            supabase.table("training_events")
            .select("title")
            .eq("id", str(updated_reg["event_id"]))
            .limit(1)
            .execute()
        )
        event_title = (
            str(ev_resp.data[0].get("title") or "Training Event")
            if ev_resp.data
            else "Training Event"
        )
        create_notification_safe(
            profile_id=str(updated_reg["profile_id"]),
            notification_type="system",
            title=f"Event Registration {payload.registration_status}: {event_title}",
            message=(
                f"Your registration for '{event_title}' has been {payload.registration_status.lower()}."
            ),
            action_url="/training-events?tab=registrations",
            dedupe_key=f"training_reg_status:{registration_id}:{payload.registration_status}",
        )

        profiles_by_id = _load_profile_map()
        return _serialize_admin_registration(updated_reg, profiles_by_id)
    except Exception as exc:
        _handle_training_db_error(exc, "update registration decision")
        raise


def mark_registration_attendance(
    registration_id: str,
    payload: AttendanceMarkUpdate,
    admin_user: AuthenticatedUser,
) -> AdminRegistrationItem:
    try:
        reg_resp = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("id", registration_id)
            .limit(1)
            .execute()
        )
        if not reg_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Registration not found.",
            )
        reg = reg_resp.data[0]
        if str(reg.get("registration_status") or "") not in CONFIRMED_REG_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Attendance can only be marked for confirmed (Registered or Approved) participants.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        upd = (
            supabase.table("training_event_registrations")
            .update(
                {
                    "attendance_status": payload.attendance_status,
                    "attendance_marked_at": now_iso,
                    "attendance_marked_by": admin_user.id,
                    "updated_at": now_iso,
                }
            )
            .eq("id", registration_id)
            .execute()
        )
        updated_reg = (
            upd.data
            or [
                {
                    **reg,
                    "attendance_status": payload.attendance_status,
                    "attendance_marked_at": now_iso,
                    "attendance_marked_by": admin_user.id,
                }
            ]
        )[0]
        profiles_by_id = _load_profile_map()
        return _serialize_admin_registration(updated_reg, profiles_by_id)
    except Exception as exc:
        _handle_training_db_error(exc, "mark attendance")
        raise


def list_training_reports() -> List[TrainingEventReportItem]:
    try:
        events = (
            supabase.table("training_events")
            .select("*")
            .order("event_date", desc=True)
            .execute()
            .data
            or []
        )
        regs = (
            supabase.table("training_event_registrations")
            .select("event_id, registration_status, attendance_status")
            .execute()
            .data
            or []
        )
        regs_by_event: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for r in regs:
            regs_by_event[str(r.get("event_id") or "")].append(r)

        report_items: List[TrainingEventReportItem] = []
        for e in events:
            eid = str(e["id"])
            eregs = regs_by_event.get(eid, [])
            active = [
                r
                for r in eregs
                if str(r.get("registration_status") or "") in ACTIVE_REG_STATUSES
            ]
            confirmed = [
                r
                for r in eregs
                if str(r.get("registration_status") or "") in CONFIRMED_REG_STATUSES
            ]
            pending_count = sum(
                1
                for r in eregs
                if str(r.get("registration_status") or "") == "Pending"
            )
            present_count = sum(
                1 for r in confirmed if str(r.get("attendance_status") or "") == "Present"
            )
            absent_count = sum(
                1 for r in confirmed if str(r.get("attendance_status") or "") == "Absent"
            )
            unmarked_count = len(confirmed) - (present_count + absent_count)
            marked = present_count + absent_count
            pct = round((present_count / marked) * 100) if marked > 0 else 0

            report_items.append(
                TrainingEventReportItem(
                    event_id=eid,
                    title=str(e.get("title") or ""),
                    category=str(e.get("category") or "Workshop"),
                    event_date=str(e.get("event_date") or ""),
                    status=str(e.get("status") or "Draft"),
                    max_capacity=int(e.get("max_capacity") or 0),
                    total_registrations=len(active),
                    confirmed_count=len(confirmed),
                    pending_count=pending_count,
                    present_count=present_count,
                    absent_count=absent_count,
                    unmarked_count=unmarked_count,
                    attendance_pct=pct,
                )
            )
        return report_items
    except Exception as exc:
        _handle_training_db_error(exc, "generate training reports")
        return []


def export_training_attendance_csv(event_id: Optional[str] = None) -> str:
    try:
        output = io.StringIO()
        writer = csv.writer(output)
        if event_id:
            ev_resp = (
                supabase.table("training_events")
                .select("id, title, event_date")
                .eq("id", event_id)
                .limit(1)
                .execute()
            )
            if not ev_resp.data:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Training event not found.",
                )
            ev = ev_resp.data[0]
            regs = list_event_registrations(event_id)
            writer.writerow(
                [
                    "Event Title",
                    "Event Date",
                    "Student Name",
                    "Course",
                    "Specialization",
                    "Graduation Year",
                    "Registration Status",
                    "Attendance Status",
                    "Attendance Marked At",
                    "Registered At",
                ]
            )
            for r in regs:
                writer.writerow(
                    [
                        ev.get("title") or "",
                        ev.get("event_date") or "",
                        r.student_name,
                        r.course or "",
                        r.specialization or "",
                        r.graduation_year or "",
                        r.registration_status,
                        r.attendance_status or "Unmarked",
                        r.attendance_marked_at or "",
                        r.registered_at or "",
                    ]
                )
        else:
            reports = list_training_reports()
            writer.writerow(
                [
                    "Event Title",
                    "Category",
                    "Event Date",
                    "Status",
                    "Max Capacity",
                    "Active Registrations",
                    "Confirmed",
                    "Pending",
                    "Present",
                    "Absent",
                    "Unmarked",
                    "Attendance Rate (%)",
                ]
            )
            for item in reports:
                writer.writerow(
                    [
                        item.title,
                        item.category,
                        item.event_date,
                        item.status,
                        item.max_capacity,
                        item.total_registrations,
                        item.confirmed_count,
                        item.pending_count,
                        item.present_count,
                        item.absent_count,
                        item.unmarked_count,
                        item.attendance_pct,
                    ]
                )
        return output.getvalue()
    except Exception as exc:
        _handle_training_db_error(exc, "export attendance CSV")
        return ""


# ---------------------------------------------------------
# Student Functions
# ---------------------------------------------------------
def _get_student_profile(current_user: AuthenticatedUser) -> Optional[Dict[str, Any]]:
    resp = (
        supabase.table("student_profiles")
        .select("id, full_name, course, specialization, graduation_year")
        .eq("user_id", current_user.id)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not resp.data:
        return None
    return resp.data[0]


def _serialize_student_event(
    row: Dict[str, Any],
    active_count: int,
    my_reg: Optional[Dict[str, Any]],
    student_course: Optional[str],
    has_profile: bool,
) -> StudentTrainingEventItem:
    max_cap = int(row.get("max_capacity") or 100)
    seats_remaining = max(0, max_cap - active_count)
    if has_profile:
        elig = _evaluate_student_event_eligibility(student_course, row)
    else:
        elig = StudentEventEligibility(
            is_eligible=False,
            reason="Complete your Student Profile before registering for training events.",
        )

    return StudentTrainingEventItem(
        id=str(row["id"]),
        title=str(row.get("title") or ""),
        description=row.get("description"),
        category=str(row.get("category") or "Workshop"),
        speaker=row.get("speaker"),
        event_date=str(row.get("event_date") or ""),
        start_time=str(row.get("start_time") or "")[:5],
        end_time=str(row.get("end_time") or "")[:5],
        venue_or_link=row.get("venue_or_link"),
        is_online=bool(row.get("is_online")),
        max_capacity=max_cap,
        seats_remaining=seats_remaining,
        registration_deadline=row.get("registration_deadline"),
        is_deadline_passed=_is_deadline_passed(row.get("registration_deadline")),
        requires_approval=bool(row.get("requires_approval")),
        target_all_students=bool(row.get("target_all_students", True)),
        target_courses=list(row.get("target_courses") or []),
        status=str(row.get("status") or "Published"),
        eligibility=elig,
        my_registration_id=str(my_reg["id"]) if my_reg else None,
        my_registration_status=(
            str(my_reg.get("registration_status") or "Registered")
            if my_reg
            else None
        ),
        my_attendance_status=my_reg.get("attendance_status") if my_reg else None,
        my_attendance_marked_at=(
            my_reg.get("attendance_marked_at") if my_reg else None
        ),
        registered_at=my_reg.get("registered_at") if my_reg else None,
    )


def list_student_published_events(
    current_user: AuthenticatedUser,
) -> List[StudentTrainingEventItem]:
    try:
        prof = _get_student_profile(current_user)
        pid = str(prof["id"]) if prof else None
        student_course = prof.get("course") if prof else None

        events = (
            supabase.table("training_events")
            .select("*")
            .eq("status", "Published")
            .order("event_date", desc=False)
            .execute()
            .data
            or []
        )
        if not events:
            return []

        regs = (
            supabase.table("training_event_registrations")
            .select("*")
            .execute()
            .data
            or []
        )
        active_counts: Counter = Counter()
        my_reg_by_event: Dict[str, Dict[str, Any]] = {}
        for r in regs:
            eid = str(r.get("event_id") or "")
            if str(r.get("registration_status") or "") in ACTIVE_REG_STATUSES:
                active_counts[eid] += 1
            if pid and str(r.get("profile_id") or "") == pid:
                my_reg_by_event[eid] = r

        return [
            _serialize_student_event(
                e,
                active_counts[str(e["id"])],
                my_reg_by_event.get(str(e["id"])),
                student_course,
                prof is not None,
            )
            for e in events
            if e.get("id")
        ]
    except Exception as exc:
        _handle_training_db_error(exc, "load training events")
        return []


def get_student_event_detail(
    current_user: AuthenticatedUser, event_id: str
) -> StudentTrainingEventItem:
    try:
        ev_resp = (
            supabase.table("training_events")
            .select("*")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not ev_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Training event not found.",
            )
        ev = ev_resp.data[0]
        if str(ev.get("status") or "") == "Draft":
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Training event not found.",
            )

        prof = _get_student_profile(current_user)
        pid = str(prof["id"]) if prof else None
        student_course = prof.get("course") if prof else None

        regs = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("event_id", event_id)
            .execute()
            .data
            or []
        )
        active_count = sum(
            1 for r in regs if str(r.get("registration_status") or "") in ACTIVE_REG_STATUSES
        )
        my_reg = next(
            (r for r in regs if pid and str(r.get("profile_id") or "") == pid),
            None,
        )
        return _serialize_student_event(
            ev, active_count, my_reg, student_course, prof is not None
        )
    except Exception as exc:
        _handle_training_db_error(exc, "load training event details")
        raise


def register_for_training_event(
    current_user: AuthenticatedUser, event_id: str
) -> StudentRegistrationItem:
    try:
        prof = _get_student_profile(current_user)
        if not prof:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please save your Student Profile before registering for an event.",
            )
        pid = str(prof["id"])

        ev_resp = (
            supabase.table("training_events")
            .select("*")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not ev_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Training event not found.",
            )
        ev = ev_resp.data[0]
        if str(ev.get("status") or "") != "Published":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This event is not open for registration.",
            )
        if _is_deadline_passed(ev.get("registration_deadline")):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The registration deadline for this event has passed.",
            )

        elig = _evaluate_student_event_eligibility(prof.get("course"), ev)
        if not elig.is_eligible:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=elig.reason or "You are not eligible for this training event.",
            )

        regs = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("event_id", event_id)
            .execute()
            .data
            or []
        )
        existing_mine = next(
            (r for r in regs if str(r.get("profile_id") or "") == pid),
            None,
        )
        if existing_mine:
            cur_status = str(existing_mine.get("registration_status") or "")
            if cur_status != "Cancelled":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="You are already registered for this event.",
                )

        active_count = sum(
            1 for r in regs if str(r.get("registration_status") or "") in ACTIVE_REG_STATUSES
        )
        max_cap = int(ev.get("max_capacity") or 100)
        if active_count >= max_cap:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This event has reached maximum participant capacity.",
            )

        initial_status = "Pending" if bool(ev.get("requires_approval")) else "Registered"
        now_iso = datetime.now(timezone.utc).isoformat()

        if existing_mine:
            upd = (
                supabase.table("training_event_registrations")
                .update(
                    {
                        "registration_status": initial_status,
                        "registered_at": now_iso,
                        "updated_at": now_iso,
                    }
                )
                .eq("id", str(existing_mine["id"]))
                .execute()
            )
            reg_row = (upd.data or [{**existing_mine, "registration_status": initial_status, "registered_at": now_iso}])[0]
        else:
            ins = (
                supabase.table("training_event_registrations")
                .insert(
                    {
                        "event_id": event_id,
                        "profile_id": pid,
                        "registration_status": initial_status,
                        "registered_at": now_iso,
                        "updated_at": now_iso,
                    }
                )
                .execute()
            )
            if not ins.data:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Unable to save registration.",
                )
            reg_row = ins.data[0]

        return StudentRegistrationItem(
            id=str(reg_row["id"]),
            event_id=event_id,
            title=str(ev.get("title") or ""),
            category=str(ev.get("category") or "Workshop"),
            speaker=ev.get("speaker"),
            event_date=str(ev.get("event_date") or ""),
            start_time=str(ev.get("start_time") or "")[:5],
            end_time=str(ev.get("end_time") or "")[:5],
            venue_or_link=ev.get("venue_or_link"),
            is_online=bool(ev.get("is_online")),
            event_status=str(ev.get("status") or "Published"),
            registration_status=str(reg_row.get("registration_status") or initial_status),
            attendance_status=reg_row.get("attendance_status"),
            attendance_marked_at=reg_row.get("attendance_marked_at"),
            registered_at=reg_row.get("registered_at"),
        )
    except Exception as exc:
        _handle_training_db_error(exc, "register for training event")
        raise


def cancel_my_training_registration(
    current_user: AuthenticatedUser, event_id: str
) -> StudentRegistrationItem:
    try:
        prof = _get_student_profile(current_user)
        if not prof:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Registration not found.",
            )
        pid = str(prof["id"])

        reg_resp = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("event_id", event_id)
            .eq("profile_id", pid)
            .limit(1)
            .execute()
        )
        if not reg_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Registration not found.",
            )
        reg = reg_resp.data[0]
        if str(reg.get("registration_status") or "") not in ACTIVE_REG_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This registration cannot be cancelled in its current status.",
            )

        ev_resp = (
            supabase.table("training_events")
            .select("*")
            .eq("id", event_id)
            .limit(1)
            .execute()
        )
        if not ev_resp.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Training event not found.",
            )
        ev = ev_resp.data[0]
        if str(ev.get("status") or "") in {"Completed", "Cancelled"}:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot cancel registration for a completed or cancelled event.",
            )
        if reg.get("attendance_status") is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot cancel registration after attendance has been marked.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        upd = (
            supabase.table("training_event_registrations")
            .update({"registration_status": "Cancelled", "updated_at": now_iso})
            .eq("id", str(reg["id"]))
            .eq("profile_id", pid)
            .execute()
        )
        updated_reg = (upd.data or [{**reg, "registration_status": "Cancelled"}])[0]
        return StudentRegistrationItem(
            id=str(updated_reg["id"]),
            event_id=event_id,
            title=str(ev.get("title") or ""),
            category=str(ev.get("category") or "Workshop"),
            speaker=ev.get("speaker"),
            event_date=str(ev.get("event_date") or ""),
            start_time=str(ev.get("start_time") or "")[:5],
            end_time=str(ev.get("end_time") or "")[:5],
            venue_or_link=ev.get("venue_or_link"),
            is_online=bool(ev.get("is_online")),
            event_status=str(ev.get("status") or "Published"),
            registration_status="Cancelled",
            attendance_status=updated_reg.get("attendance_status"),
            attendance_marked_at=updated_reg.get("attendance_marked_at"),
            registered_at=updated_reg.get("registered_at"),
        )
    except Exception as exc:
        _handle_training_db_error(exc, "cancel training registration")
        raise


def list_my_training_registrations(
    current_user: AuthenticatedUser,
) -> List[StudentRegistrationItem]:
    try:
        prof = _get_student_profile(current_user)
        if not prof:
            return []
        pid = str(prof["id"])

        regs = (
            supabase.table("training_event_registrations")
            .select("*")
            .eq("profile_id", pid)
            .order("registered_at", desc=True)
            .execute()
            .data
            or []
        )
        if not regs:
            return []

        event_ids = list({str(r["event_id"]) for r in regs if r.get("event_id")})
        events = (
            supabase.table("training_events")
            .select("*")
            .in_("id", event_ids)
            .execute()
            .data
            or []
        )
        events_by_id = {str(e["id"]): e for e in events if e.get("id")}

        items: List[StudentRegistrationItem] = []
        for r in regs:
            eid = str(r.get("event_id") or "")
            ev = events_by_id.get(eid, {})
            items.append(
                StudentRegistrationItem(
                    id=str(r["id"]),
                    event_id=eid,
                    title=str(ev.get("title") or "Training Event"),
                    category=str(ev.get("category") or "Workshop"),
                    speaker=ev.get("speaker"),
                    event_date=str(ev.get("event_date") or ""),
                    start_time=str(ev.get("start_time") or "")[:5],
                    end_time=str(ev.get("end_time") or "")[:5],
                    venue_or_link=ev.get("venue_or_link"),
                    is_online=bool(ev.get("is_online")),
                    event_status=str(ev.get("status") or "Published"),
                    registration_status=str(r.get("registration_status") or "Registered"),
                    attendance_status=r.get("attendance_status"),
                    attendance_marked_at=r.get("attendance_marked_at"),
                    registered_at=r.get("registered_at"),
                )
            )
        return items
    except Exception as exc:
        _handle_training_db_error(exc, "load your training registrations")
        return []
