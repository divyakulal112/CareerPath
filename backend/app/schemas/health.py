"""Schemas for root status and health-check responses."""

from pydantic import BaseModel, Field


class RootResponse(BaseModel):
    """Response model for the API root endpoint."""

    message: str = Field(..., description="Welcome message for the API.")
    status: str = Field(..., description="Current application run status.")
    version: str = Field(..., description="Configured API semantic version.")


class HealthResponse(BaseModel):
    """Response model for service health checks."""

    status: str = Field(..., description="Health status indicator.")
    service: str = Field(..., description="Service name.")
    environment: str = Field(..., description="Active deployment environment.")
    version: str = Field(..., description="Configured API semantic version.")
