"""Deterministic Smart Opportunity Matching Engine for CareerMind."""

from decimal import Decimal, ROUND_HALF_UP
import re
from typing import Dict, Iterable, List, Optional, Tuple

from app.core.auth import AuthenticatedUser
from app.schemas.opportunities import (
    MatchStatus,
    OpportunityItem,
    OpportunityListData,
)
from app.services.profile_service import get_my_profile
from app.services.resume_service import list_my_analyses
from app.services.skill_service import list_my_skills

# Conservative, exact skill aliases only.
# Deliberately excludes overly broad mappings (e.g., Java != JavaScript, C != C++ != C#).
SAFE_SKILL_ALIASES: Dict[str, str] = {
    "js": "javascript",
    "ecmascript": "javascript",
    "ts": "typescript",
    "py": "python",
    "reactjs": "react",
    "react.js": "react",
    "react js": "react",
    "nodejs": "node.js",
    "node js": "node.js",
    "node": "node.js",
    "nextjs": "next.js",
    "next js": "next.js",
    "vuejs": "vue",
    "vue.js": "vue",
    "vue js": "vue",
    "expressjs": "express",
    "express.js": "express",
    "express js": "express",
    "postgres": "postgresql",
    "postgresql": "postgresql",
    "mongo": "mongodb",
    "mongodb": "mongodb",
    "rest": "rest api",
    "rest api": "rest api",
    "rest apis": "rest api",
    "restful": "rest api",
    "restful api": "rest api",
    "restful apis": "rest api",
    "html5": "html",
    "css3": "css",
    "tailwind": "tailwind css",
    "tailwindcss": "tailwind css",
    "tailwind css": "tailwind css",
    "ms excel": "excel",
    "microsoft excel": "excel",
    "asp dot net": "asp.net",
    "asp.net": "asp.net",
    "aspnet": "asp.net",
    "ml": "machine learning",
    "dl": "deep learning",
    "sklearn": "scikit-learn",
    "scikit learn": "scikit-learn",
    "k8s": "kubernetes",
    "amazon web services": "aws",
    "google cloud": "gcp",
    "google cloud platform": "gcp",
    "microsoft azure": "azure",
    "communication skills": "communication",
    "problem-solving": "problem solving",
    "cicd": "ci/cd",
    "ci cd": "ci/cd",
    "ui ux": "ui/ux",
    "ux/ui": "ui/ux",
    "powerbi": "power bi",
    "c sharp": "c#",
    "cpp": "c++",
}

_ALIGNMENT_DISCLAIMER = (
    "This score measures skill alignment only, not hiring probability, "
    "and missing skills do not make you ineligible."
)


def normalize_skill_name(skill: str) -> str:
    """Trim, collapse whitespace, case-fold, and apply conservative safe aliases."""
    cleaned = re.sub(r"\s+", " ", (skill or "").strip()).lower()
    if not cleaned:
        return ""
    return SAFE_SKILL_ALIASES.get(cleaned, cleaned)


def deduplicate_skills(skills: Iterable[str]) -> List[Tuple[str, str]]:
    """Return unique (canonical_key, display_label) pairs preserving first-seen label."""
    result: List[Tuple[str, str]] = []
    seen = set()
    for raw in skills:
        if not isinstance(raw, str):
            continue
        display = re.sub(r"\s+", " ", raw.strip())
        canonical = normalize_skill_name(display)
        if canonical and canonical not in seen:
            seen.add(canonical)
            result.append((canonical, display))
    return result


def collect_student_skills(current_user: AuthenticatedUser) -> Dict[str, str]:
    """Gather deduplicated skills for the authenticated student from profile, skills, and saved resume analyses."""
    raw_skills: List[str] = []

    # 1. Student profile technical_skills (optional if profile not yet created)
    try:
        profile = get_my_profile(current_user)
        if profile and profile.technical_skills:
            raw_skills.extend(profile.technical_skills)
    except Exception:
        pass

    # 2. Student skills from student_skills table
    try:
        skills = list_my_skills(current_user)
        for skill in skills:
            if skill.skill_name:
                raw_skills.append(skill.skill_name)
    except Exception:
        pass

    # 3. Optional resume-extracted skills from saved resume analyses
    try:
        analyses = list_my_analyses(current_user)
        for analysis in analyses:
            extracted = analysis.extracted_data
            if extracted and extracted.skills:
                raw_skills.extend(extracted.skills)
    except Exception:
        pass

    return {canonical: display for canonical, display in deduplicate_skills(raw_skills)}


def _round_percentage(matched_count: int, total_count: int) -> int:
    """Round (matched_count / total_count) * 100 consistently using ROUND_HALF_UP."""
    ratio = (Decimal(matched_count) * Decimal(100)) / Decimal(total_count)
    return int(ratio.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def calculate_opportunity_match(
    student_skill_map: Dict[str, str],
    required_skills: Iterable[str],
) -> Dict[str, object]:
    """Deterministically compute explainable skill alignment for a single opportunity."""
    unique_required = deduplicate_skills(required_skills)
    total_required = len(unique_required)

    if total_required == 0:
        return {
            "match_score": None,
            "matched_skills": [],
            "missing_skills": [],
            "total_required_skills": 0,
            "matched_skill_count": 0,
            "match_status": "insufficient_listing_data",
            "explanation": (
                "This listing does not specify required skills, so a skill alignment score "
                f"cannot be calculated. {_ALIGNMENT_DISCLAIMER}"
            ),
        }

    if not student_skill_map:
        missing_all = [display for _, display in unique_required]
        return {
            "match_score": None,
            "matched_skills": [],
            "missing_skills": missing_all,
            "total_required_skills": total_required,
            "matched_skill_count": 0,
            "match_status": "profile_incomplete",
            "explanation": (
                "Add skills to your Student Profile, My Skills, or a saved resume analysis "
                f"to calculate skill alignment. {_ALIGNMENT_DISCLAIMER}"
            ),
        }

    matched_skills: List[str] = []
    missing_skills: List[str] = []
    for canonical, display in unique_required:
        if canonical in student_skill_map:
            matched_skills.append(display)
        else:
            missing_skills.append(display)

    matched_count = len(matched_skills)
    score = _round_percentage(matched_count, total_required)

    if matched_count == total_required:
        summary = f"Matched all {total_required} listed skills for this opportunity."
    elif matched_count > 0:
        summary = (
            f"Matched {matched_count} of {total_required} listed skills "
            f"({', '.join(matched_skills[:4])}{'...' if matched_count > 4 else ''})."
        )
    else:
        summary = (
            f"Matched 0 of {total_required} listed skills based on your current profile and saved resume data."
        )

    return {
        "match_score": score,
        "matched_skills": matched_skills,
        "missing_skills": missing_skills,
        "total_required_skills": total_required,
        "matched_skill_count": matched_count,
        "match_status": "calculated",
        "explanation": f"{summary} {_ALIGNMENT_DISCLAIMER}",
    }


def enrich_opportunities_with_matching(
    current_user: AuthenticatedUser,
    opportunities_data: OpportunityListData,
) -> OpportunityListData:
    """Attach deterministic skill-matching fields to already-fetched opportunities."""
    student_skill_map = collect_student_skills(current_user)

    enriched_items: List[OpportunityItem] = []
    for item in opportunities_data.items:
        match_info = calculate_opportunity_match(student_skill_map, item.skills)
        status_val: MatchStatus = match_info["match_status"]  # type: ignore[assignment]
        enriched_items.append(
            item.model_copy(
                update={
                    "match_score": match_info["match_score"],
                    "matched_skills": match_info["matched_skills"],
                    "missing_skills": match_info["missing_skills"],
                    "total_required_skills": match_info["total_required_skills"],
                    "matched_skill_count": match_info["matched_skill_count"],
                    "match_status": status_val,
                    "explanation": match_info["explanation"],
                }
            )
        )

    return opportunities_data.model_copy(update={"items": enriched_items})
