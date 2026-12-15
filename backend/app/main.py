
"""FastAPI application entry point for CareerMind."""
from fastapi import HTTPException
from app.database import supabase
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, Literal
from app.api.router import api_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers


class StudentProfile(BaseModel):
    full_name: str
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    target_role: Optional[str] = None
    interests: list[str] = Field(default_factory=list)


class StudentProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    course: Optional[str] = None
    specialization: Optional[str] = None
    graduation_year: Optional[int] = None
    target_role: Optional[str] = None
    interests: Optional[list[str]] = None

class SkillUpdate(BaseModel):
    skill_name: Optional[str] = None
    category: Optional[Literal["Technical", "Soft Skills", "Tools & Technologies"]] = None
    proficiency: Optional[Literal["Beginner", "Intermediate", "Advanced"]] = None
    description: Optional[str] = None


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
@app.get("/api/db-health")
def database_health():
    try:
        response = (
            supabase
            .table("student_profiles")
            .select("id", count="exact", head=True)
            .execute()
        )

        return {
            "status": "connected",
            "table": "student_profiles",
            "records": response.count or 0
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Database connection check failed"
        )

@app.post("/api/profiles")
def create_profile(profile: StudentProfile):
    try:
        response = (
            supabase
            .table("student_profiles")
            .insert(profile.model_dump())
            .execute()
        )

        return {
            "message": "Student profile saved successfully!",
            "data": response.data
        }

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Could not save student profile"
        )

@app.get("/api/profiles/{profile_id}")
def get_profile(profile_id: str):
    try:
        response = (
            supabase
            .table("student_profiles")
            .select("*")
            .eq("id", profile_id)
            .limit(1)
            .execute()
        )
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not retrieve student profile"
        )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Student profile not found"
        )

    return {
        "message": "Profile retrieved successfully!",
        "data": response.data[0]
    }
@app.get("/api/profiles/{profile_id}")
def get_profile(profile_id: str):
    try:
        response = (
            supabase
            .table("student_profiles")
            .select("*")
            .eq("id", profile_id)
            .limit(1)
            .execute()
        )
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not retrieve student profile"
        )

    if not response.data:
        raise HTTPException(
            status_code=404,
            detail="Student profile not found"
        )

    return {
        "message": "Profile retrieved successfully!",
        "data": response.data[0]
    }


@app.patch("/api/profiles/{profile_id}")
def update_profile(
    profile_id: str,
    profile: StudentProfileUpdate
):
    updates = profile.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=400,
            detail="No fields provided for update"
        )

    try:
        response = (
            supabase
            .table("student_profiles")
            .update(updates)
            .eq("id", profile_id)
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Student profile not found"
            )

        return {
            "message": "Profile updated successfully!",
            "data": response.data[0]
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not update student profile"
        )


@app.delete("/api/profiles/{profile_id}")
def delete_profile(profile_id: str):
    try:
        response = (
            supabase
            .table("student_profiles")
            .delete()
            .eq("id", profile_id)
            .select("id")
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Student profile not found"
            )

        return {
            "message": "Student profile deleted successfully!",
            "deleted_id": profile_id
        }

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not delete student profile"
        )


from typing import Literal

class SkillCreate(BaseModel):
    profile_id: str
    skill_name: str
    category: Literal[
        "Technical",
        "Soft Skills",
        "Tools & Technologies"
    ]
    proficiency: Literal[
        "Beginner",
        "Intermediate",
        "Advanced"
    ]
    description: Optional[str] = None


@app.post("/api/skills")
def create_skill(skill: SkillCreate):
    try:
        response = (
            supabase
            .table("student_skills")
            .insert(skill.model_dump())
            .execute()
        )

        return {
            "message": "Skill added successfully!",
            "data": response.data
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not save student skill"
        )


@app.get("/api/skills/{profile_id}")
def get_skills(profile_id: str):
    try:
        response = (
            supabase
            .table("student_skills")
            .select("*")
            .eq("profile_id", profile_id)
            .execute()
        )

        return {
            "message": "Skills retrieved successfully!",
            "data": response.data
        }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not retrieve student skills"
        )
@app.patch("/api/skills/{skill_id}")
def update_skill(skill_id: str, skill: SkillUpdate):
    try:
        update_data = skill.model_dump(exclude_unset=True)

        if not update_data:
            raise HTTPException(
                status_code=400,
                detail="No fields provided for update"
            )

        response = (
            supabase
            .table("student_skills")
            .update(update_data)
            .eq("id", skill_id)
            .select("*")
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Skill not found"
            )

        return {
            "message": "Skill updated successfully!",
            "data": response.data
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not update skill")

@app.delete("/api/skills/{skill_id}")
def delete_skill(skill_id: str):
    try:
        response = (
            supabase
            .table("student_skills")
            .delete()
            .eq("id", skill_id)
            .select("id")
            .execute()
        )

        if not response.data:
            raise HTTPException(
                status_code=404,
                detail="Skill not found"
            )

        return {
            "message": "Skill deleted successfully!",
            "deleted_id": skill_id
        }

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Could not delete skill"
        )
