"""Business logic for authenticated Career Goals and Roadmap Tasks CRUD."""

from typing import Any, Dict, List, Optional

from fastapi import HTTPException, status

from app.core.auth import AuthenticatedUser
from app.database import supabase
from app.schemas.career_goals import (
    CareerGoalCreate,
    CareerGoalData,
    CareerGoalUpdate,
    RoadmapTaskCreate,
    RoadmapTaskData,
    RoadmapTaskUpdate,
)


def _get_student_profile_id(current_user: AuthenticatedUser) -> Optional[str]:
    """Resolve the authenticated student's own student_profiles.id."""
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


def _to_goal_data(row: Dict[str, Any]) -> CareerGoalData:
    return CareerGoalData(
        id=str(row["id"]),
        profile_id=str(row["profile_id"]),
        target_role=row.get("target_role") or "",
        industry=row.get("industry"),
        description=row.get("description"),
        target_date=row.get("target_date"),
        priority=row.get("priority") or "Medium",
        status=row.get("status") or "Not Started",
        created_at=row.get("created_at"),
    )


def _to_task_data(row: Dict[str, Any]) -> RoadmapTaskData:
    return RoadmapTaskData(
        id=str(row["id"]),
        goal_id=str(row["goal_id"]),
        title=row.get("title") or "",
        description=row.get("description"),
        category=row.get("category"),
        duration=row.get("duration"),
        status=row.get("status") or "Not Started",
        created_at=row.get("created_at"),
    )


def _get_owned_goal_row(
    current_user: AuthenticatedUser, goal_id: str
) -> Dict[str, Any]:
    """Verify that a career goal exists and belongs to the authenticated student."""
    owned_profile_id = _get_student_profile_id(current_user)
    if not owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this career goal.",
        )

    resp = (
        supabase.table("career_goals")
        .select("*")
        .eq("id", goal_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Career goal not found.",
        )

    row = resp.data[0]
    if str(row.get("profile_id")) != owned_profile_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access this career goal.",
        )

    return row


def _get_owned_task_row(
    current_user: AuthenticatedUser, task_id: str
) -> Dict[str, Any]:
    """Verify that a roadmap task exists and belongs to one of the student's goals."""
    resp = (
        supabase.table("roadmap_tasks")
        .select("*")
        .eq("id", task_id)
        .limit(1)
        .execute()
    )
    if not resp.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Roadmap task not found.",
        )

    task_row = resp.data[0]
    _get_owned_goal_row(current_user, str(task_row["goal_id"]))
    return task_row


def list_my_goals(current_user: AuthenticatedUser) -> List[CareerGoalData]:
    """Return all career goals belonging to the authenticated student."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return []

        response = (
            supabase.table("career_goals")
            .select("*")
            .eq("profile_id", owned_profile_id)
            .order("created_at", desc=True)
            .execute()
        )
        return [_to_goal_data(row) for row in (response.data or [])]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not retrieve career goals.",
        )


def create_my_goal(
    current_user: AuthenticatedUser, payload: CareerGoalCreate
) -> CareerGoalData:
    """Create a career goal linked strictly to the authenticated student's profile."""
    try:
        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please create your Student Profile first before adding career goals.",
            )

        existing_resp = (
            supabase.table("career_goals")
            .select("id, target_role")
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        duplicate = any(
            isinstance(row.get("target_role"), str)
            and row["target_role"].strip().lower() == payload.target_role.lower()
            for row in (existing_resp.data or [])
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You already have a career goal for this target role.",
            )

        insert_payload = {
            "profile_id": owned_profile_id,
            "target_role": payload.target_role,
            "industry": payload.industry,
            "description": payload.description,
            "target_date": payload.target_date,
            "priority": payload.priority,
            "status": payload.status,
        }

        response = (
            supabase.table("career_goals").insert(insert_payload).execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Career goal creation did not return a record.",
            )

        return _to_goal_data(response.data[0])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not save career goal.",
        )


def update_my_goal(
    current_user: AuthenticatedUser, goal_id: str, payload: CareerGoalUpdate
) -> CareerGoalData:
    """Update a career goal owned by the authenticated student."""
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided for update.",
        )

    try:
        existing = _get_owned_goal_row(current_user, goal_id)
        owned_profile_id = str(existing["profile_id"])

        if "target_role" in updates and updates["target_role"]:
            existing_resp = (
                supabase.table("career_goals")
                .select("id, target_role")
                .eq("profile_id", owned_profile_id)
                .execute()
            )
            duplicate = any(
                str(row.get("id")) != goal_id
                and isinstance(row.get("target_role"), str)
                and row["target_role"].strip().lower() == updates["target_role"].lower()
                for row in (existing_resp.data or [])
            )
            if duplicate:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Another career goal with this target role already exists.",
                )

        response = (
            supabase.table("career_goals")
            .update(updates)
            .eq("id", goal_id)
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Career goal not found.",
            )

        return _to_goal_data(response.data[0])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not update career goal.",
        )


def delete_my_goal(current_user: AuthenticatedUser, goal_id: str) -> str:
    """Delete an owned career goal and its associated roadmap tasks."""
    try:
        existing = _get_owned_goal_row(current_user, goal_id)
        owned_profile_id = str(existing["profile_id"])

        # Remove linked roadmap tasks first for clean deletion regardless of cascade settings
        supabase.table("roadmap_tasks").delete().eq("goal_id", goal_id).execute()

        response = (
            supabase.table("career_goals")
            .delete()
            .eq("id", goal_id)
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Career goal not found.",
            )

        return goal_id
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not delete career goal.",
        )


def list_my_roadmap_tasks(
    current_user: AuthenticatedUser, goal_id: Optional[str] = None
) -> List[RoadmapTaskData]:
    """Return roadmap tasks owned by the authenticated student."""
    try:
        if goal_id is not None:
            _get_owned_goal_row(current_user, goal_id)
            response = (
                supabase.table("roadmap_tasks")
                .select("*")
                .eq("goal_id", goal_id)
                .order("created_at", desc=False)
                .execute()
            )
            return [_to_task_data(row) for row in (response.data or [])]

        owned_profile_id = _get_student_profile_id(current_user)
        if not owned_profile_id:
            return []

        goals_resp = (
            supabase.table("career_goals")
            .select("id")
            .eq("profile_id", owned_profile_id)
            .execute()
        )
        owned_goal_ids = [str(row["id"]) for row in (goals_resp.data or [])]
        if not owned_goal_ids:
            return []

        tasks_resp = (
            supabase.table("roadmap_tasks")
            .select("*")
            .in_("goal_id", owned_goal_ids)
            .order("created_at", desc=False)
            .execute()
        )
        return [_to_task_data(row) for row in (tasks_resp.data or [])]
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not retrieve roadmap tasks.",
        )


def create_my_roadmap_task(
    current_user: AuthenticatedUser, payload: RoadmapTaskCreate
) -> RoadmapTaskData:
    """Create a roadmap task under a goal owned by the authenticated student."""
    try:
        goal_id_str = str(payload.goal_id)
        _get_owned_goal_row(current_user, goal_id_str)

        insert_payload = {
            "goal_id": goal_id_str,
            "title": payload.title,
            "description": payload.description,
            "category": payload.category,
            "duration": payload.duration,
            "status": payload.status,
        }

        response = (
            supabase.table("roadmap_tasks").insert(insert_payload).execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Roadmap task creation did not return a record.",
            )

        return _to_task_data(response.data[0])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not save roadmap task.",
        )


def update_my_roadmap_task(
    current_user: AuthenticatedUser, task_id: str, payload: RoadmapTaskUpdate
) -> RoadmapTaskData:
    """Update a roadmap task owned by the authenticated student."""
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided for update.",
        )

    try:
        existing = _get_owned_task_row(current_user, task_id)
        goal_id_str = str(existing["goal_id"])

        response = (
            supabase.table("roadmap_tasks")
            .update(updates)
            .eq("id", task_id)
            .eq("goal_id", goal_id_str)
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Roadmap task not found.",
            )

        return _to_task_data(response.data[0])
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not update roadmap task.",
        )


def delete_my_roadmap_task(
    current_user: AuthenticatedUser, task_id: str
) -> str:
    """Delete a roadmap task owned by the authenticated student."""
    try:
        existing = _get_owned_task_row(current_user, task_id)
        goal_id_str = str(existing["goal_id"])

        response = (
            supabase.table("roadmap_tasks")
            .delete()
            .eq("id", task_id)
            .eq("goal_id", goal_id_str)
            .execute()
        )
        if not response.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Roadmap task not found.",
            )

        return task_id
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not delete roadmap task.",
        )
