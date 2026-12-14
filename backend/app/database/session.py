"""Database connection placeholder for future persistence integration.

Database connectivity (such as Supabase/PostgreSQL) will be configured here
in a later phase. No live database connection is opened during this stage.
"""

from fastapi import status

from app.core.exceptions import AppException


def get_database_session() -> None:
    """Placeholder dependency until a database client is configured."""
    raise AppException(
        detail="Database integration is not configured yet.",
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        error_code="DATABASE_NOT_CONFIGURED",
    )
