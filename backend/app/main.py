
"""FastAPI application entry point for CareerMind."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.router import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the FastAPI application."""

    runtime_settings = settings or get_settings()

    application = FastAPI(
        title=runtime_settings.app_name,
        description=runtime_settings.app_description,
        version=runtime_settings.app_version,
        debug=runtime_settings.debug,
    )

    # Allow requests from the local React frontend
    application.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:4173",
            "http://127.0.0.1:4173",
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(application)
    application.include_router(api_router)

    return application


app = create_app()
