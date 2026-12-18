"""Security, eligibility, status-history, and CRUD tests for Admin Placement Management."""

import unittest
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app
from app.services import admin_placement_service


def _student_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-student-1",
        email="student@example.edu",
        full_name="Student One",
        role="student",
    )


def _admin_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-admin-99",
        email="admin@college.edu",
        full_name="Placement Officer",
        role="admin",
    )


PROF_ELIGIBLE = "11111111-1111-1111-1111-111111111111"
PROF_INELIGIBLE = "22222222-2222-2222-2222-222222222222"


class _InMemoryTable:
    def __init__(self, store, name):
        self._store = store
        self._name = name
        self._op = "select"
        self._filters = []
        self._payload = None
        self._order_col = None
        self._order_desc = False
        self._limit = None

    def select(self, *_args, **_kwargs):
        self._op = "select"
        return self

    def insert(self, payload):
        self._op = "insert"
        self._payload = payload
        return self

    def update(self, payload):
        self._op = "update"
        self._payload = payload
        return self

    def eq(self, col, val):
        self._filters.append(("eq", col, val))
        return self

    def in_(self, col, vals):
        self._filters.append(("in", col, list(vals)))
        return self

    def order(self, col, desc=False):
        self._order_col = col
        self._order_desc = desc
        return self

    def limit(self, n):
        self._limit = n
        return self

    def _matches(self, row):
        for kind, col, val in self._filters:
            if kind == "eq" and row.get(col) != val:
                return False
            if kind == "in" and row.get(col) not in val:
                return False
        return True

    def execute(self):
        res = MagicMock()
        rows = self._store.setdefault(self._name, [])
        if self._op == "select":
            matched = [dict(r) for r in rows if self._matches(r)]
            if self._order_col:
                matched.sort(
                    key=lambda r: str(r.get(self._order_col) or ""),
                    reverse=self._order_desc,
                )
            if self._limit is not None:
                matched = matched[: self._limit]
            res.data = matched
            return res

        if self._op == "insert":
            item = dict(self._payload)
            item.setdefault("id", str(uuid4()))
            item.setdefault("created_at", "2026-12-17T18:00:00+00:00")
            rows.append(item)
            res.data = [dict(item)]
            return res

        if self._op == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(dict(row))
            res.data = updated
            return res

        res.data = []
        return res


class _FakeSupabase:
    def __init__(self, store):
        self._store = store

    def table(self, name):
        return _InMemoryTable(self._store, name)


def _initial_store():
    return {
        "student_profiles": [
            {
                "id": PROF_ELIGIBLE,
                "full_name": "Aarav Mehta",
                "course": "B.Tech",
                "specialization": "Computer Science",
                "graduation_year": 2026,
                "target_role": "Backend Engineer",
                "interests": ["Cloud", "APIs"],
                "created_at": "2026-12-01T10:00:00+00:00",
            },
            {
                "id": PROF_INELIGIBLE,
                "full_name": "Riya Sen",
                "course": "MCA",
                "specialization": "Analytics",
                "graduation_year": 2028,
                "target_role": "",
                "interests": [],
                "created_at": "2026-12-02T10:00:00+00:00",
            },
        ],
        "student_skills": [
            {"profile_id": PROF_ELIGIBLE, "skill_name": "Python"},
            {"profile_id": PROF_ELIGIBLE, "skill_name": "SQL"},
            {"profile_id": PROF_INELIGIBLE, "skill_name": "Excel"},
        ],
        "resumes": [
            {"id": "res-1", "profile_id": PROF_ELIGIBLE},
        ],
        "resume_analyses": [],
        "placement_companies": [],
        "placement_drives": [],
        "placement_drive_applications": [],
        "placement_application_status_history": [],
    }


class TestAdminPlacementManagement(unittest.TestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    def test_unauthenticated_and_student_access_blocked(self):
        client = TestClient(app)
        endpoints = [
            ("GET", "/api/admin/placement-management/summary"),
            ("GET", "/api/admin/placement-management/companies"),
            ("POST", "/api/admin/placement-management/companies"),
            ("GET", "/api/admin/placement-management/drives"),
            ("POST", "/api/admin/placement-management/drives"),
        ]
        # Unauthenticated -> 401
        for method, path in endpoints:
            resp = client.request(method, path, json={})
            self.assertEqual(resp.status_code, 401, f"{method} {path}")

        # Student role -> 403
        app.dependency_overrides[get_current_user] = _student_user
        for method, path in endpoints:
            resp = client.request(method, path, json={})
            self.assertEqual(resp.status_code, 403, f"{method} {path}")

    def test_full_company_drive_eligibility_application_and_status_history_flow(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)
        store = _initial_store()

        with patch.object(admin_placement_service, "supabase", _FakeSupabase(store)):
            # 1. Create company
            comp_resp = client.post(
                "/api/admin/placement-management/companies",
                json={
                    "name": "Acme Cloud Systems",
                    "industry": "Cloud Infrastructure",
                    "location": "Bengaluru",
                    "website": "https://acme.example.com",
                    "description": "Enterprise cloud platform",
                },
            )
            self.assertEqual(comp_resp.status_code, 201)
            company_id = comp_resp.json()["data"]["id"]

            # 2. Edit company
            edit_comp = client.patch(
                f"/api/admin/placement-management/companies/{company_id}",
                json={"location": "Hyderabad"},
            )
            self.assertEqual(edit_comp.status_code, 200)
            self.assertEqual(edit_comp.json()["data"]["location"], "Hyderabad")

            # 3. Create placement drive with real eligibility criteria
            drive_resp = client.post(
                "/api/admin/placement-management/drives",
                json={
                    "company_id": company_id,
                    "job_title": "Graduate Backend Engineer",
                    "job_description": "Build distributed Python APIs",
                    "location": "Hyderabad",
                    "salary_package": "12 LPA",
                    "eligible_courses": ["B.Tech"],
                    "eligible_graduation_years": [2026],
                    "min_profile_completion_pct": 80,
                    "require_resume": True,
                    "required_skills": ["Python", "SQL"],
                },
            )
            self.assertEqual(drive_resp.status_code, 201)
            drive_id = drive_resp.json()["data"]["id"]
            self.assertEqual(drive_resp.json()["data"]["status"], "Open")

            # 4. Evaluate eligibility across students
            elig_resp = client.get(
                f"/api/admin/placement-management/drives/{drive_id}/eligibility"
            )
            self.assertEqual(elig_resp.status_code, 200)
            elig_items = {
                item["profile_id"]: item for item in elig_resp.json()["data"]
            }

            # Aarav meets all criteria
            self.assertTrue(elig_items[PROF_ELIGIBLE]["eligibility"]["is_eligible"])
            self.assertEqual(elig_items[PROF_ELIGIBLE]["eligibility"]["unmet_criteria"], [])

            # Riya fails course, graduation year, profile completion, resume, and skills
            riya_elig = elig_items[PROF_INELIGIBLE]["eligibility"]
            self.assertFalse(riya_elig["is_eligible"])
            self.assertEqual(riya_elig["missing_skills"], ["Python", "SQL"])
            unmet_joined = " | ".join(riya_elig["unmet_criteria"])
            self.assertIn("Course 'MCA'", unmet_joined)
            self.assertIn("Graduation year 2028", unmet_joined)
            self.assertIn("Profile completion", unmet_joined)
            self.assertIn("No saved or uploaded resume", unmet_joined)
            self.assertIn("Missing required skills: Python, SQL", unmet_joined)

            # 5. Record student application & verify initial status history
            app_resp = client.post(
                f"/api/admin/placement-management/drives/{drive_id}/applications",
                json={"profile_id": PROF_ELIGIBLE, "notes": "Submitted campus form"},
            )
            self.assertEqual(app_resp.status_code, 201)
            app_data = app_resp.json()["data"]
            app_id = app_data["id"]
            self.assertEqual(app_data["status"], "Applied")
            self.assertEqual(len(app_data["status_history"]), 1)
            self.assertEqual(app_data["status_history"][0]["to_status"], "Applied")
            self.assertEqual(app_data["status_history"][0]["changed_by"], "user-admin-99")

            # Duplicate application -> 409
            dup_resp = client.post(
                f"/api/admin/placement-management/drives/{drive_id}/applications",
                json={"profile_id": PROF_ELIGIBLE},
            )
            self.assertEqual(dup_resp.status_code, 409)

            # 6. Update status Applied -> Shortlisted -> Selected & verify audit history
            st1 = client.patch(
                f"/api/admin/placement-management/applications/{app_id}/status",
                json={"status": "Shortlisted", "note": "Passed aptitude round"},
            )
            self.assertEqual(st1.status_code, 200)
            self.assertEqual(st1.json()["data"]["status"], "Shortlisted")

            st2 = client.patch(
                f"/api/admin/placement-management/applications/{app_id}/status",
                json={"status": "Selected", "note": "Offer extended"},
            )
            self.assertEqual(st2.status_code, 200)
            history = st2.json()["data"]["status_history"]
            self.assertEqual(len(history), 3)
            statuses_seen = [(h["from_status"], h["to_status"]) for h in history]
            self.assertIn((None, "Applied"), statuses_seen)
            self.assertIn(("Applied", "Shortlisted"), statuses_seen)
            self.assertIn(("Shortlisted", "Selected"), statuses_seen)

            # 7. Verify summary KPIs & company history counts
            summary = client.get("/api/admin/placement-management/summary").json()["data"]
            self.assertEqual(summary["total_companies"], 1)
            self.assertEqual(summary["active_drives"], 1)
            self.assertEqual(summary["total_applicants"], 1)
            self.assertEqual(summary["selected_students"], 1)

            companies = client.get("/api/admin/placement-management/companies").json()["data"]
            self.assertEqual(companies[0]["drives_count"], 1)
            self.assertEqual(companies[0]["selected_count"], 1)

            # 8. Close and Cancel drive; verify cancelled drive rejects new applications
            close_resp = client.patch(
                f"/api/admin/placement-management/drives/{drive_id}/status",
                json={"status": "Closed"},
            )
            self.assertEqual(close_resp.status_code, 200)
            self.assertEqual(close_resp.json()["data"]["status"], "Closed")

            cancel_resp = client.patch(
                f"/api/admin/placement-management/drives/{drive_id}/status",
                json={"status": "Cancelled"},
            )
            self.assertEqual(cancel_resp.status_code, 200)
            blocked_app = client.post(
                f"/api/admin/placement-management/drives/{drive_id}/applications",
                json={"profile_id": PROF_INELIGIBLE},
            )
            self.assertEqual(blocked_app.status_code, 400)

    def test_missing_tables_pgrst205_returns_503(self):
        app.dependency_overrides[get_current_user] = _admin_user
        client = TestClient(app)

        broken = MagicMock()
        broken.table.side_effect = RuntimeError("PGRST205: Could not find the table")
        with patch.object(admin_placement_service, "supabase", broken):
            resp = client.get("/api/admin/placement-management/summary")
            self.assertEqual(resp.status_code, 503)
            self.assertIn("placement_management_tables.sql", resp.text)


if __name__ == "__main__":
    unittest.main()
