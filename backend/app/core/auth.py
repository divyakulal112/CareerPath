"""Authentication and role verification dependencies using Supabase Auth."""

from dataclasses import dataclass
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import supabase

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="SupabaseBearerAuth",
    bearerFormat="JWT",
    description=(
        "Paste your Supabase Auth JWT access_token obtained after signing in "
        "(Swagger automatically adds the 'Bearer ' prefix)."
    ),
)


@dataclass(frozen=True)
class AuthenticatedUser:
    """Verified Supabase user context extracted from a Bearer access token."""

    id: str
    email: Optional[str]
    full_name: Optional[str]
    role: str


def _extract_full_name(user_obj: object) -> Optional[str]:
    metadata = getattr(user_obj, "user_metadata", None) or {}
    if isinstance(metadata, dict):
        full_name = metadata.get("full_name") or metadata.get("name")
        if isinstance(full_name, str) and full_name.strip():
            return full_name.strip()

    email = getattr(user_obj, "email", None)
    if isinstance(email, str) and "@" in email:
        return email.split("@", 1)[0]
    return None


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> AuthenticatedUser:
    """Verify the Supabase JWT access token and resolve the user's verified role."""
    if not credentials or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Missing Bearer access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials

    try:
        auth_response = supabase.auth.get_user(token)
        supa_user = getattr(auth_response, "user", None)
    except Exception as exc:
        err_text = str(exc).lower()
        if "expired" in err_text or "token is expired" in err_text:
            detail = "Supabase access token has expired. Please sign in again."
        else:
            detail = "Invalid Supabase access token."
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=detail,
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not supa_user or not getattr(supa_user, "id", None):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Supabase access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = str(supa_user.id)

    try:
        role_response = (
            supabase.table("user_roles")
            .select("role")
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify user role.",
        )

    if not role_response.data:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No verified role assigned to this account.",
        )

    role = role_response.data[0].get("role")
    if role not in {"student", "admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Unrecognized account role.",
        )

    return AuthenticatedUser(
        id=user_id,
        email=getattr(supa_user, "email", None),
        full_name=_extract_full_name(supa_user),
        role=role,
    )


def require_student(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    """Ensure the authenticated user holds the student role."""
    if current_user.role != "student":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only student accounts can access this resource.",
        )
    return current_user


def require_admin(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AuthenticatedUser:
    """Ensure the authenticated user holds the verified admin role."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrator accounts can access this resource.",
        )
    return current_user
