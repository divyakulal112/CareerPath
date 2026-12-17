"""Authenticated FastAPI routes for Student Notifications."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.notifications import (
    NotificationDeleteResponse,
    NotificationListResponse,
    NotificationReadAllResponse,
    NotificationSingleResponse,
    NotificationType,
)
from app.services.notification_service import (
    delete_notification,
    list_my_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("/me", response_model=NotificationListResponse)
def get_my_notifications(
    unread_only: bool = Query(default=False),
    notification_type: Optional[NotificationType] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(require_student),
) -> NotificationListResponse:
    """List notifications and unread count for the authenticated student."""
    data = list_my_notifications(
        current_user,
        unread_only=unread_only,
        notification_type=notification_type,
        limit=limit,
    )
    return NotificationListResponse(
        message="Notifications fetched successfully",
        data=data,
    )


@router.patch("/read-all", response_model=NotificationReadAllResponse)
def read_all_notifications(
    current_user: AuthenticatedUser = Depends(require_student),
) -> NotificationReadAllResponse:
    """Mark all unread notifications owned by the authenticated student as read."""
    updated_count, unread_count = mark_all_notifications_read(current_user)
    return NotificationReadAllResponse(
        message="All notifications marked as read",
        updated_count=updated_count,
        unread_count=unread_count,
    )


@router.patch("/{notification_id}/read", response_model=NotificationSingleResponse)
def read_single_notification(
    notification_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> NotificationSingleResponse:
    """Mark a single owned notification as read."""
    updated = mark_notification_read(current_user, str(notification_id))
    return NotificationSingleResponse(
        message="Notification marked as read",
        data=updated,
    )


@router.delete("/{notification_id}", response_model=NotificationDeleteResponse)
def remove_notification(
    notification_id: UUID,
    current_user: AuthenticatedUser = Depends(require_student),
) -> NotificationDeleteResponse:
    """Delete an owned notification."""
    deleted_id = delete_notification(current_user, str(notification_id))
    return NotificationDeleteResponse(
        message="Notification deleted successfully",
        deleted_id=deleted_id,
    )
