"""FastAPI application entry point for CareerMind."""

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.database import supabase


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""
    runtime_settings = settings or get_settings()

    application = FastAPI(
        title=runtime_settings.app_name,
        description=runtime_settings.app_description,
        version=runtime_settings.app_version,
        debug=runtime_settings.debug,
    )

    default_local_origins = [
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    cors_origins = list(
        dict.fromkeys([*default_local_origins, *runtime_settings.allowed_origins])
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins,
        allow_origin_regex=runtime_settings.allowed_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(application)
    application.include_router(api_router)

    return application


app = create_app()


@app.get("/api/db-health")
def database_health():
    try:
        response = (
            supabase.table("student_profiles")
            .select("id", count="exact", head=True)
            .execute()
        )

        return {
            "status": "connected",
            "table": "student_profiles",
            "records": response.count or 0,
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Database connection check failed",
        )
