"""Asynchronous Youth4work public jobs API client and response normalizer."""

from typing import Any, Dict, List, Optional

from fastapi import status
import httpx

from app.core.exceptions import AppException
from app.schemas.opportunities import (
    OpportunityItem,
    OpportunityListData,
    OpportunitySearchParams,
)

YOUTH4WORK_SEARCH_JOBS_URL = (
    "https://mcp.youth4work.com/api/v1/public/tools/search_jobs"
)
YOUTH4WORK_TIMEOUT = httpx.Timeout(connect=5.0, read=12.0, write=5.0, pool=5.0)

_TYPE_LABELS: Dict[str, str] = {
    "full-time": "Full-Time",
    "part-time": "Part-Time",
    "internship": "Internship",
    "work-from-home": "Work From Home",
}


def _clean_optional_str(value: Any) -> Optional[str]:
    if value is None:
        return None
    text = str(value).strip()
    return text if text else None


def _parse_skills_field(raw_skills: Any) -> List[str]:
    if isinstance(raw_skills, list):
        candidates = [str(item).strip() for item in raw_skills]
    elif isinstance(raw_skills, str):
        candidates = [part.strip() for part in raw_skills.split(",")]
    else:
        return []

    skills: List[str] = []
    seen = set()
    for skill in candidates:
        if skill and skill.lower() not in seen:
            seen.add(skill.lower())
            skills.append(skill)
    return skills


def _normalize_job_item(raw: Dict[str, Any], fallback_index: int) -> Optional[OpportunityItem]:
    title = _clean_optional_str(raw.get("title"))
    if not title:
        return None

    external_id = _clean_optional_str(raw.get("id"))
    raw_type = (_clean_optional_str(raw.get("type")) or "").lower()

    opportunity_type = _TYPE_LABELS.get(raw_type) or (
        _clean_optional_str(raw.get("type"))
    )
    category = "internship" if raw_type == "internship" else "job"
    work_mode = "Remote" if raw_type == "work-from-home" else None

    is_gov_raw = raw.get("government")
    is_government = is_gov_raw if isinstance(is_gov_raw, bool) else None

    return OpportunityItem(
        id=f"youth4work-{external_id}" if external_id else f"youth4work-item-{fallback_index}",
        external_id=external_id,
        title=title,
        company=_clean_optional_str(raw.get("company")),
        location=_clean_optional_str(raw.get("city")),
        opportunity_type=opportunity_type,
        category=category,
        work_mode=work_mode,
        experience_years=_clean_optional_str(raw.get("experienceYears")),
        skills=_parse_skills_field(raw.get("skills")),
        is_government=is_government,
        posted_date=_clean_optional_str(raw.get("posted")),
        source="Youth4work",
        source_url=_clean_optional_str(raw.get("url")),
        match_score=None,
    )


async def search_youth4work_opportunities(
    params: OpportunitySearchParams,
) -> OpportunityListData:
    """Query Youth4work's public search_jobs API and return normalized opportunities."""
    payload: Dict[str, Any] = {"page": params.page}
    if params.query:
        payload["query"] = params.query
    if params.city:
        payload["city"] = params.city
    if params.type:
        payload["type"] = params.type

    try:
        async with httpx.AsyncClient(timeout=YOUTH4WORK_TIMEOUT) as client:
            response = await client.post(
                YOUTH4WORK_SEARCH_JOBS_URL,
                json=payload,
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                },
            )
    except httpx.TimeoutException as exc:
        raise AppException(
            detail="Youth4work job search timed out. Please try again shortly.",
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            error_code="UPSTREAM_TIMEOUT",
        ) from exc
    except httpx.RequestError as exc:
        raise AppException(
            detail="Unable to reach the Youth4work jobs service right now.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="UPSTREAM_CONNECTION_ERROR",
        ) from exc

    if response.status_code == status.HTTP_429_TOO_MANY_REQUESTS:
        raise AppException(
            detail="Youth4work rate limit reached. Please wait a moment and try again.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            error_code="UPSTREAM_RATE_LIMITED",
        )

    if response.status_code >= 400:
        raise AppException(
            detail="Youth4work jobs service returned an unexpected error.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="UPSTREAM_HTTP_ERROR",
        )

    try:
        body = response.json()
    except ValueError as exc:
        raise AppException(
            detail="Received an invalid JSON response from Youth4work.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="UPSTREAM_INVALID_JSON",
        ) from exc

    if not isinstance(body, dict) or not isinstance(body.get("results"), list):
        raise AppException(
            detail="Received an unexpected payload structure from Youth4work.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            error_code="UPSTREAM_INVALID_PAYLOAD",
        )

    items: List[OpportunityItem] = []
    for idx, raw_item in enumerate(body["results"]):
        if isinstance(raw_item, dict):
            normalized = _normalize_job_item(raw_item, idx)
            if normalized is not None:
                items.append(normalized)

    page = body.get("page") if isinstance(body.get("page"), int) else params.page
    page_size = (
        body.get("pageSize") if isinstance(body.get("pageSize"), int) else len(items)
    )
    has_more = bool(body.get("hasMore", False))

    return OpportunityListData(
        items=items,
        page=page,
        page_size=page_size,
        has_more=has_more,
        total_returned=len(items),
        source="Youth4work",
        browse_all_url=_clean_optional_str(body.get("browseAll")),
        applied_filters=payload,
    )
