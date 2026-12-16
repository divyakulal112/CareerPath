"""Authenticated Career Goals and Learning Roadmap API endpoints."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.career_goals import (
    CareerGoalCreate,
    CareerGoalDeleteResponse,
    CareerGoalListResponse,
    CareerGoalSingleResponse,
    CareerGoalUpdate,
    RoadmapTaskCreate,
    RoadmapTaskDeleteResponse,
    RoadmapTaskListResponse,
    RoadmapTaskSingleResponse,
    RoadmapTaskUpdate,
)
from app.services import career_goals_service

router = APIRouter(tags=["Career Goals & Roadmap"])


@router.get(
    "/api/goals/me",
    response_model=CareerGoalListResponse,
    summary="List Authenticated Student Career Goals",
)
def read_my_goals(
    current_user: AuthenticatedUser = Depends(require_student),
) -> CareerGoalListResponse:
    """Return all career goals belonging to the signed-in student."""
    goals = career_goals_service.list_my_goals(current_user)
    return CareerGoalListResponse(
        message="Career goals retrieved successfully!",
        data=goals,
    )


@router.post(
    "/api/goals",
    response_model=CareerGoalSingleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Career Goal",
)
def create_my_goal(
    payload: CareerGoalCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> CareerGoalSingleResponse:
    """Create a career goal for the signed-in student."""
    created = career_goals_service.create_my_goal(current_user, payload)
    return CareerGoalSingleResponse(
        message="Career goal created successfully!",
        data=created,
    )


@router.patch(
    "/api/goals/{goal_id}",
    response_model=CareerGoalSingleResponse,
    summary="Update Career Goal (Owner Only)",
)
def update_my_goal(
    goal_id: UUID,
    payload: CareerGoalUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> CareerGoalSingleResponse:
    """Update a career goal owned by the signed-in student."""
    updated = career_goals_service.update_my_goal(
        current_user, str(goal_id), payload
    )
    return CareerGoalSingleResponse(
        message="Career goal updated successfully!",
        data=updated,
    )


@router.delete(
    "/api/goals/{goal_id}",
    response_model=CareerGoalDeleteResponse,
    summary="Delete Career Goal (Owner Only)",
)
def delete_my_goal(
    goal_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> CareerGoalDeleteResponse:
    """Delete a career goal and its roadmap tasks."""
    deleted_id = career_goals_service.delete_my_goal(current_user, str(goal_id))
    return CareerGoalDeleteResponse(
        message="Career goal deleted successfully!",
        deleted_id=deleted_id,
    )


@router.get(
    "/api/roadmap-tasks/me",
    response_model=RoadmapTaskListResponse,
    summary="List Authenticated Student Roadmap Tasks",
)
def read_my_roadmap_tasks(
    goal_id: Optional[UUID] = Query(default=None),
    current_user: AuthenticatedUser = Depends(require_student),
) -> RoadmapTaskListResponse:
    """Return roadmap tasks belonging to the signed-in student."""
    tasks = career_goals_service.list_my_roadmap_tasks(
        current_user, goal_id=str(goal_id) if goal_id else None
    )
    return RoadmapTaskListResponse(
        message="Roadmap tasks retrieved successfully!",
        data=tasks,
    )


@router.post(
    "/api/roadmap-tasks",
    response_model=RoadmapTaskSingleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create Roadmap Task",
)
def create_my_roadmap_task(
    payload: RoadmapTaskCreate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> RoadmapTaskSingleResponse:
    """Create a roadmap task under an owned career goal."""
    created = career_goals_service.create_my_roadmap_task(current_user, payload)
    return RoadmapTaskSingleResponse(
        message="Roadmap task created successfully!",
        data=created,
    )


@router.patch(
    "/api/roadmap-tasks/{task_id}",
    response_model=RoadmapTaskSingleResponse,
    summary="Update Roadmap Task (Owner Only)",
)
def update_my_roadmap_task(
    task_id: UUID,
    payload: RoadmapTaskUpdate,
    current_user: AuthenticatedUser = Depends(require_student),
) -> RoadmapTaskSingleResponse:
    """Update a roadmap task owned by the signed-in student."""
    updated = career_goals_service.update_my_roadmap_task(
        current_user, str(task_id), payload
    )
    return RoadmapTaskSingleResponse(
        message="Roadmap task updated successfully!",
        data=updated,
    )


@router.delete(
    "/api/roadmap-tasks/{task_id}",
    response_model=RoadmapTaskDeleteResponse,
    summary="Delete Roadmap Task (Owner Only)",
)
def delete_my_roadmap_task(
    task_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> RoadmapTaskDeleteResponse:
    """Delete a roadmap task owned by the signed-in student."""
    deleted_id = career_goals_service.delete_my_roadmap_task(
        current_user, str(task_id)
    )
    return RoadmapTaskDeleteResponse(
        message="Roadmap task deleted successfully!",
        deleted_id=deleted_id,
    )
