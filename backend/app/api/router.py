"""Central router aggregating all CareerMind API route modules."""

from fastapi import APIRouter

from app.api.routes.achievements import router as achievements_router
from app.api.routes.admin import router as admin_router
from app.api.routes.admin_placements import router as admin_placements_router
from app.api.routes.admin_training_events import router as admin_training_events_router
from app.api.routes.applications import router as applications_router
from app.api.routes.career import router as career_router
from app.api.routes.career_goals import router as career_goals_router
from app.api.routes.health import router as health_router
from app.api.routes.interviews import router as interviews_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.opportunities import router as opportunities_router
from app.api.routes.profiles import router as profiles_router
from app.api.routes.resumes import router as resumes_router
from app.api.routes.skills import router as skills_router
from app.api.routes.student_placements import router as student_placements_router
from app.api.routes.student_training_events import router as student_training_events_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(career_router)
api_router.include_router(profiles_router)
api_router.include_router(skills_router)
api_router.include_router(career_goals_router)
api_router.include_router(resumes_router)
api_router.include_router(opportunities_router)
api_router.include_router(applications_router)
api_router.include_router(interviews_router)
api_router.include_router(achievements_router)
api_router.include_router(notifications_router)
api_router.include_router(admin_router)
api_router.include_router(admin_placements_router)
api_router.include_router(admin_training_events_router)
api_router.include_router(student_placements_router)
api_router.include_router(student_training_events_router)
