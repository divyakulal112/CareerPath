"""Authenticated FastAPI routes for Career Explorer opportunities."""

from typing import Optional

from fastapi import APIRouter, Depends, Query

from app.core.auth import AuthenticatedUser, require_student
from app.schemas.opportunities import (
    OpportunityListResponse,
    OpportunitySearchParams,
    Youth4workJobType,
)
from app.services.opportunity_matching_service import (
    enrich_opportunities_with_matching,
)
from app.services.youth4work_service import search_youth4work_opportunities

router = APIRouter(prefix="/api/opportunities", tags=["Opportunities"])


@router.get("", response_model=OpportunityListResponse)
async def list_opportunities(
    query: Optional[str] = Query(
        default=None,
        max_length=100,
        description="Search keywords for job title, skill, or company.",
    ),
    city: Optional[str] = Query(
        default=None,
        max_length=100,
        description="Optional city filter.",
    ),
    type: Optional[Youth4workJobType] = Query(
        default=None,
        description="Optional opportunity type: full-time, part-time, internship, work-from-home.",
    ),
    page: int = Query(
        default=1,
        ge=1,
        le=50,
        description="Page number between 1 and 50.",
    ),
    current_user: AuthenticatedUser = Depends(require_student),
) -> OpportunityListResponse:
    """Fetch live Youth4work opportunities and enrich with deterministic skill matching."""
    search_params = OpportunitySearchParams(
        query=query,
        city=city,
        type=type,
        page=page,
    )
    data = await search_youth4work_opportunities(search_params)
    enriched_data = enrich_opportunities_with_matching(current_user, data)
    return OpportunityListResponse(
        message="Opportunities fetched successfully from Youth4work",
        data=enriched_data,
    )
