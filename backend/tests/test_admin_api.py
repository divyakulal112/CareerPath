"""Security and functional tests for read-only Administrator Portal endpoints."""

import unittest
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
import pymupdf

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app
from app.services import admin_service


def _student_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-student-1",
        email="student@example.edu",
        full_name="Student One",
        role="student",
    )


def _admin_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-admin-1",
        email="admin@college.edu",
        full_name="Placement Admin",
        role="admin",
    )


def _make_exec_result(data):
    res = MagicMock()
    res.data = data
    return res


class _FakeQuery:
    def __init__(self, handler, table):
        self._handler = handler
        self._table = table
        self._filters = {}

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, col, val):
        self._filters[col] = val
        return self

    def in_(self, col, vals):
        self._filters[col] = list(vals)
        return self

    def limit(self, *_args, **_kwargs):
        return self

    def execute(self):
        return self._handler(self._table, self._filters)


class _FakeStorageBucket:
    def __init__(self, files):
        self._files = files

    def download(self, path):
        if path not in self._files:
            raise FileNotFoundError(path)
        return self._files[path]


class _FakeStorage:
    def __init__(self, files):
        self._files = files

    def from_(self, _bucket):
        return _FakeStorageBucket(self._files)


class _FakeSupabase:
    def __init__(self, handler, storage_files=None):
        self._handler = handler
        self.storage = _FakeStorage(storage_files or {})

    def table(self, name):
        return _FakeQuery(self._handler, name)


SAMPLE_PROF_1 = "11111111-1111-1111-1111-111111111111"
SAMPLE_PROF_2 = "22222222-2222-2222-2222-222222222222"
UNKNOWN_PROF = "99999999-9999-9999-9999-999999999999"
SAMPLE_RESUME_1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
SAMPLE_ANALYSIS_1 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"
SAMPLE_PDF_PATH = "user-student-1/abc_aarav_resume.pdf"


def _build_real_two_page_pdf() -> bytes:
    doc = pymupdf.open()
    p1 = doc.new_page()
    p1.insert_text((72, 72), "Aarav Mehta - Resume Page 1")
    p2 = doc.new_page()
    p2.insert_text((72, 72), "Projects & Certifications - Page 2")
    raw = doc.tobytes()
    doc.close()
    return raw


SAMPLE_PDF_BYTES = _build_real_two_page_pdf()


def _sample_db_handler(table, filters):
    data_map = {
        "student_profiles": [
            {
                "id": SAMPLE_PROF_1,
                "full_name": "Aarav Mehta",
                "course": "B.Tech",
                "specialization": "Computer Science",
                "graduation_year": 2026,
                "target_role": "Backend Developer",
                "interests": ["APIs", "Cloud"],
                "created_at": "2026-12-10T10:00:00+00:00",
            },
            {
                "id": SAMPLE_PROF_2,
                "full_name": "Meera Iyer",
                "course": "MCA",
                "specialization": "Data Science",
                "graduation_year": 2027,
                "target_role": "",
                "interests": [],
                "created_at": "2026-12-12T10:00:00+00:00",
            },
        ],
        "student_skills": [
            {"profile_id": SAMPLE_PROF_1, "skill_name": "Python", "category": "Technical", "proficiency": "Advanced"},
            {"profile_id": SAMPLE_PROF_1, "skill_name": "FastAPI", "category": "Technical", "proficiency": "Intermediate"},
            {"profile_id": SAMPLE_PROF_2, "skill_name": "python", "category": "Technical", "proficiency": "Intermediate"},
        ],
        "career_goals": [
            {
                "id": "goal-1",
                "profile_id": SAMPLE_PROF_1,
                "target_role": "Backend Developer",
                "industry": "Tech",
                "target_date": "2026-12-30",
                "priority": "High",
                "status": "In Progress",
            }
        ],
        "roadmap_tasks": [
            {"goal_id": "goal-1", "status": "Completed"},
            {"goal_id": "goal-1", "status": "In Progress"},
        ],
        "resumes": [
            {
                "id": SAMPLE_RESUME_1,
                "profile_id": SAMPLE_PROF_1,
                "title": "Backend Resume",
                "template": "graduate",
                "content": {
                    "personal": {"full_name": "Aarav Mehta", "email": "aarav@example.edu"},
                    "summary": "Backend engineer focused on Python and FastAPI.",
                },
                "source_type": "builder",
                "storage_path": None,
                "file_name": None,
                "created_at": "2026-12-14T10:00:00+00:00",
                "updated_at": "2026-12-15T10:00:00+00:00",
            }
        ],
        "resume_analyses": [
            {
                "id": SAMPLE_ANALYSIS_1,
                "profile_id": SAMPLE_PROF_1,
                "file_name": "Aarav_Resume.pdf",
                "storage_path": SAMPLE_PDF_PATH,
                "target_role": "Backend Developer",
                "created_at": "2026-12-15T12:00:00+00:00",
            }
        ],
        "student_applications": [
            {
                "id": "app-1",
                "profile_id": SAMPLE_PROF_1,
                "title": "Backend Intern",
                "company": "Acme",
                "opportunity_type": "Internship",
                "status": "Interview",
                "applied_date": "2026-12-11",
                "deadline_date": "2026-12-25",
            },
            {
                "id": "app-2",
                "profile_id": SAMPLE_PROF_1,
                "title": "SDE Intern",
                "company": "BetaCorp",
                "opportunity_type": "Internship",
                "status": "Offer",
                "applied_date": "2026-12-09",
                "deadline_date": None,
            },
            {
                "id": "app-3",
                "profile_id": SAMPLE_PROF_2,
                "title": "Data Intern",
                "company": "Gamma",
                "opportunity_type": "Internship",
                "status": "Saved",
                "applied_date": None,
                "deadline_date": None,
            },
        ],
        "interview_sessions": [
            {
                "id": "int-1",
                "profile_id": SAMPLE_PROF_1,
                "target_role": "Backend Developer",
                "interview_type": "Technical",
                "difficulty": "Intermediate",
                "persona": "Technical Lead",
                "status": "Completed",
                "answered_questions": 5,
                "total_questions": 5,
                "created_at": "2026-12-14T10:00:00+00:00",
            }
        ],
        "student_achievements": [
            {
                "profile_id": SAMPLE_PROF_1,
                "achievement_key": "profile_complete",
                "category": "Profile",
                "unlocked_at": "2026-12-15T10:00:00+00:00",
            }
        ],
    }

    rows = list(data_map.get(table, []))
    for col, val in filters.items():
        if isinstance(val, list):
            rows = [r for r in rows if r.get(col) in val]
        else:
            rows = [r for r in rows if r.get(col) == val]
    return _make_exec_result(rows)


class TestAdminApiSecurityAndFunctionality(unittest.TestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    def test_unauthenticated_requests_return_401(self):
        client = TestClient(app)
        self.assertEqual(client.get("/api/admin/overview").status_code, 401)
        self.assertEqual(client.get("/api/admin/students").status_code, 401)
        self.assertEqual(client.get(f"/api/admin/students/{SAMPLE_PROF_1}").status_code, 401)
        self.assertEqual(client.get("/api/admin/placements").status_code, 401)

    def test_student_role_cannot_access_admin_endpoints_403(self):
        app.dependency_overrides[get_current_user] = _student_user
        client = TestClient(app)
        self.assertEqual(client.get("/api/admin/overview").status_code, 403)
        self.assertEqual(client.get("/api/admin/students").status_code, 403)
        self.assertEqual(client.get(f"/api/admin/students/{SAMPLE_PROF_1}").status_code, 403)
        self.assertEqual(client.get("/api/admin/placements").status_code, 403)

    def test_admin_role_cannot_access_student_only_endpoints_403(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)
        self.assertEqual(client.get("/api/achievements/me").status_code, 403)
        self.assertEqual(client.get("/api/notifications/me").status_code, 403)

    def test_admin_overview_aggregates_real_shared_tables(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)
        with patch.object(admin_service, "supabase", _FakeSupabase(_sample_db_handler)):
            resp = client.get("/api/admin/overview")

        self.assertEqual(resp.status_code, 200)
        data = resp.json()["data"]
        self.assertEqual(data["total_students"], 2)
        self.assertEqual(data["profiles_completed"], 1)
        self.assertEqual(data["students_with_skills"], 2)
        self.assertEqual(data["students_with_resumes"], 1)
        self.assertEqual(data["total_roadmap_tasks"], 2)
        self.assertEqual(data["completed_roadmap_tasks"], 1)
        self.assertEqual(data["overall_roadmap_progress_pct"], 50)
        self.assertEqual(data["total_applications"], 3)
        self.assertEqual(data["submitted_applications"], 2)
        self.assertEqual(data["interviews_count"], 1)
        self.assertEqual(data["offers_count"], 1)
        self.assertEqual(data["completed_mock_interviews"], 1)
        self.assertEqual(data["total_achievements_unlocked"], 1)

    def test_admin_students_filters_and_pagination(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)
        with patch.object(admin_service, "supabase", _FakeSupabase(_sample_db_handler)):
            # Pagination: page_size=1
            p1 = client.get("/api/admin/students?page=1&page_size=1")
            self.assertEqual(p1.status_code, 200)
            d1 = p1.json()["data"]
            self.assertEqual(d1["total"], 2)
            self.assertEqual(d1["total_pages"], 2)
            self.assertEqual(len(d1["items"]), 1)

            # Filter by course & readiness
            f1 = client.get("/api/admin/students?course=B.Tech&readiness=complete")
            self.assertEqual(f1.status_code, 200)
            fd = f1.json()["data"]
            self.assertEqual(fd["total"], 1)
            self.assertEqual(fd["items"][0]["full_name"], "Aarav Mehta")

            # Filter by search + graduation_year
            f2 = client.get("/api/admin/students?search=Meera&graduation_year=2027")
            self.assertEqual(f2.status_code, 200)
            self.assertEqual(f2.json()["data"]["total"], 1)
            self.assertEqual(f2.json()["data"]["items"][0]["full_name"], "Meera Iyer")

            # Invalid page_size rejected with 422
            bad = client.get("/api/admin/students?page_size=500")
            self.assertEqual(bad.status_code, 422)

    def test_admin_student_detail_and_invalid_profile_ids(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)
        with patch.object(admin_service, "supabase", _FakeSupabase(_sample_db_handler)):
            ok = client.get(f"/api/admin/students/{SAMPLE_PROF_1}")
            self.assertEqual(ok.status_code, 200)
            detail = ok.json()["data"]
            self.assertEqual(detail["summary"]["full_name"], "Aarav Mehta")
            self.assertEqual(len(detail["skills"]), 2)
            self.assertEqual(len(detail["applications"]), 2)
            self.assertEqual(len(detail["mock_interviews"]), 1)
            self.assertEqual(len(detail["achievements"]), 1)
            # Ensure no private secrets or raw storage paths are exposed
            raw_text = ok.text.lower()
            self.assertNotIn("storage_path", raw_text)
            self.assertNotIn("answer_text", raw_text)

            # Unknown UUID -> 404
            missing = client.get(f"/api/admin/students/{UNKNOWN_PROF}")
            self.assertEqual(missing.status_code, 404)

            # Malformed UUID -> 422
            malformed = client.get("/api/admin/students/not-a-uuid")
            self.assertEqual(malformed.status_code, 422)

    def test_admin_placements_funnel_cohorts_and_top_skills(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)
        with patch.object(admin_service, "supabase", _FakeSupabase(_sample_db_handler)):
            resp = client.get("/api/admin/placements")

        self.assertEqual(resp.status_code, 200)
        data = resp.json()["data"]
        self.assertEqual(data["funnel"]["total_applications"], 3)
        self.assertEqual(data["funnel"]["saved"], 1)
        self.assertEqual(data["funnel"]["interview"], 1)
        self.assertEqual(data["funnel"]["offer"], 1)
        self.assertEqual(data["funnel"]["unique_applicants"], 1)
        self.assertEqual(len(data["cohorts"]), 2)
        # Python appears across both students (case-insensitively deduplicated)
        self.assertEqual(data["top_skills"][0]["skill_name"], "Python")
        self.assertEqual(data["top_skills"][0]["student_count"], 2)

    def test_admin_student_resume_pdf_security_and_streaming(self):
        client = TestClient(app)
        pdf_url = (
            f"/api/admin/students/{SAMPLE_PROF_1}/resumes/{SAMPLE_ANALYSIS_1}/pdf"
            "?record_kind=uploaded_pdf"
        )

        # Unauthenticated -> 401
        self.assertEqual(client.get(pdf_url).status_code, 401)

        # Student role -> 403
        app.dependency_overrides[get_current_user] = _student_user
        self.assertEqual(client.get(pdf_url).status_code, 403)

        # Admin role with private storage file -> 200 inline PDF
        app.dependency_overrides[get_current_user] = _admin_user
        fake_sb = _FakeSupabase(
            _sample_db_handler,
            storage_files={SAMPLE_PDF_PATH: SAMPLE_PDF_BYTES},
        )
        with patch.object(admin_service, "supabase", fake_sb):
            ok = client.get(pdf_url)
            self.assertEqual(ok.status_code, 200)
            self.assertEqual(ok.headers.get("content-type"), "application/pdf")
            self.assertIn('inline; filename="Aarav_Resume.pdf"', ok.headers.get("content-disposition", ""))
            self.assertEqual(ok.headers.get("cache-control"), "private, no-store")
            self.assertTrue(ok.content.startswith(b"%PDF-"))

            # Download mode -> attachment disposition
            dl = client.get(f"{pdf_url}&download=true")
            self.assertEqual(dl.status_code, 200)
            self.assertIn('attachment; filename="Aarav_Resume.pdf"', dl.headers.get("content-disposition", ""))

            # Ownership check: requesting student 1's resume under student 2's profile_id -> 404
            wrong_student = client.get(
                f"/api/admin/students/{SAMPLE_PROF_2}/resumes/{SAMPLE_ANALYSIS_1}/pdf"
                "?record_kind=uploaded_pdf"
            )
            self.assertEqual(wrong_student.status_code, 404)

            # Builder resume PDF rendering -> 200 valid PDF
            builder_resp = client.get(
                f"/api/admin/students/{SAMPLE_PROF_1}/resumes/{SAMPLE_RESUME_1}/pdf"
                "?record_kind=resume"
            )
            self.assertEqual(builder_resp.status_code, 200)
            self.assertEqual(builder_resp.headers.get("content-type"), "application/pdf")
            self.assertTrue(builder_resp.content.startswith(b"%PDF-"))

            # PDF metadata endpoint -> returns accurate page_count (2) & filename
            meta_resp = client.get(
                f"/api/admin/students/{SAMPLE_PROF_1}/resumes/{SAMPLE_ANALYSIS_1}/pdf/meta"
                "?record_kind=uploaded_pdf"
            )
            self.assertEqual(meta_resp.status_code, 200)
            self.assertEqual(meta_resp.json()["data"]["page_count"], 2)
            self.assertEqual(meta_resp.json()["data"]["filename"], "Aarav_Resume.pdf")

            # PDF page preview PNG endpoint -> valid PNG bytes & private cache-control
            page_resp = client.get(
                f"/api/admin/students/{SAMPLE_PROF_1}/resumes/{SAMPLE_ANALYSIS_1}/pdf/pages/2"
                "?record_kind=uploaded_pdf&zoom=1.25"
            )
            self.assertEqual(page_resp.status_code, 200)
            self.assertEqual(page_resp.headers.get("content-type"), "image/png")
            self.assertEqual(page_resp.headers.get("cache-control"), "private, no-store")
            self.assertTrue(page_resp.content.startswith(b"\x89PNG"))

            # Out-of-range page -> 404
            bad_page = client.get(
                f"/api/admin/students/{SAMPLE_PROF_1}/resumes/{SAMPLE_ANALYSIS_1}/pdf/pages/9"
                "?record_kind=uploaded_pdf"
            )
            self.assertEqual(bad_page.status_code, 404)


if __name__ == "__main__":
    unittest.main()
