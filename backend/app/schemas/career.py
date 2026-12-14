"""Schemas for CareerMind platform career overview responses."""

from typing import List

from pydantic import BaseModel, Field


class CareerOverviewResponse(BaseModel):
    """Response model for the GET /api/career endpoint."""

    message: str = Field(..., description="Backend status message for the dashboard.")
    features: List[str] = Field(
        ..., description="List of available CareerMind platform features."
    )
