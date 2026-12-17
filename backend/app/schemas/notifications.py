"""Pydantic schemas for authenticated Student Notifications endpoints."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

NotificationType = Literal[
    "achievement",
    "deadline",
    "interview",
    "application",
    "resume",
    "system",
]


def validate_internal_action_url(value: Optional[str]) -> Optional[str]:
    """Allow only safe internal relative routes starting with '/' (no external or protocol URLs)."""
    if value is None:
        return None
    cleaned = str(value).strip()
    if not cleaned:
        return None
    if (
        not cleaned.startswith("/")
        or "//" in cleaned
        or len(cleaned) > 255
        or any(ch in cleaned for ch in ("\r", "\n", "\t"))
    ):
        raise ValueError("action_url must be a safe internal relative route starting with '/'.")
    return cleaned


class NotificationData(BaseModel):
    """Serialized student notification record returned by FastAPI."""

    id: str
    profile_id: str
    notification_type: NotificationType
    title: str
    message: str
    action_url: Optional[str] = None
    dedupe_key: Optional[str] = None
    is_read: bool = False
    read_at: Optional[str] = None
    created_at: Optional[str] = None


class NotificationListData(BaseModel):
    """Notification feed payload with unread and total counts."""

    notifications: List[NotificationData] = Field(default_factory=list)
    unread_count: int = 0
    total_count: int = 0


class NotificationListResponse(BaseModel):
    """Standard CareerMind response envelope for listing student notifications."""

    message: str
    data: NotificationListData


class NotificationSingleResponse(BaseModel):
    """Standard CareerMind response envelope for a single notification."""

    message: str
    data: NotificationData


class NotificationReadAllResponse(BaseModel):
    """Standard CareerMind response envelope for marking all notifications as read."""

    message: str
    updated_count: int = 0
    unread_count: int = 0


class NotificationDeleteResponse(BaseModel):
    """Standard CareerMind response envelope for deleting a notification."""

    message: str
    deleted_id: str
