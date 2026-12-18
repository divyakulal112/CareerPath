"""End-to-end backend tests for Student Placement Opportunities, eligibility, and notifications."""

import unittest
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app
from app.services import (
    admin_placement_service,
    notification_service,
    student_placement_service,
)


USER_ELIGIBLE = "user-student-eligible"
USER_INELIGIBLE = "user-student-ineligible"
PROF_ELIGIBLE = "11111111-1111-1111-1111-111111111111"
PROF_INELIGIBLE = "22222222-2222-2222-2222-222222222222"


def _eligible_student() -> AuthenticatedUser:
    return AuthenticatedUser(
        id=USER_ELIGIBLE,
        email="aarav@college.edu",
        full_name="Aarav Mehta",
        role="student",
    )


def _ineligible_student() -> AuthenticatedUser:
    return AuthenticatedUser(
        id=USER_INELIGIBLE,
        email="riya@college.edu",
        full_name="Riya Sen",
        role="student",
    )


def _admin_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-admin-1",
        email="admin@college.edu",
        full_name="Placement Officer",
        role="admin",
    )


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
            # Enforce unique (profile_id, dedupe_key) on student_notifications
            if self._name == "student_notifications" and item.get("dedupe_key"):
                for existing in rows:
                    if (
                        existing.get("profile_id") == item.get("profile_id")
                        and existing.get("dedupe_key") == item.get("dedupe_key")
                    ):
                        raise RuntimeError("23505 duplicate key value violates unique constraint")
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
                "user_id": USER_ELIGIBLE,
                "full_name": "Aarav Mehta",
                "course": "B.Tech",
                "specialization": "Computer Science",
                "graduation_year": 2026,
                "target_role": "Backend Engineer",
                "interests": ["Cloud"],
                "created_at": "2026-12-01T10:00:00+00:00",
            },
            {
                "id": PROF_INELIGIBLE,
                "user_id": USER_INELIGIBLE,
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
            {"profile_id": PROF_ELIGIBLE, "skill_name": "FastAPI"},
            {"profile_id": PROF_INELIGIBLE, "skill_name": "Excel"},
        ],
        "resumes": [{"id": "res-1", "profile_id": PROF_ELIGIBLE}],
        "resume_analyses": [],
        "student_notifications": [],
        "placement_companies": [],
        "placement_drives": [],
        "placement_drive_applications": [],
        "placement_application_status_history": [],
    }


class TestStudentPlacementIntegration(unittest.TestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    def test_role_isolation_between_student_and_admin_placement_routes(self):
        client = TestClient(app)
        # Unauthenticated -> 401
        self.assertEqual(client.get("/api/placements/drives").status_code, 401)
        self.assertEqual(client.get("/api/placements/applications/me").status_code, 401)

        # Admin cannot access student-only placement endpoints -> 403
        app.dependency_overrides[get_current_user] = _admin_user
        self.assertEqual(client.get("/api/placements/drives").status_code, 403)
        self.assertEqual(client.get("/api/placements/applications/me").status_code, 403)

    def test_admin_publish_notifies_eligible_students_and_student_apply_workflow(self):
        client = TestClient(app)
        store = _initial_store()
        fake_sb = _FakeSupabase(store)

        with (
            patch.object(admin_placement_service, "supabase", fake_sb),
            patch.object(student_placement_service, "supabase", fake_sb),
            patch.object(notification_service, "supabase", fake_sb),
        ):
            # 1. Admin creates company & publishes Open drive
            app.dependency_overrides[get_current_user] = _admin_user
            comp = client.post(
                "/api/admin/placement-management/companies",
                json={"name": "Nimbus Tech", "industry": "Cloud", "location": "Pune"},
            )
            self.assertEqual(comp.status_code, 201)
            company_id = comp.json()["data"]["id"]

            drive_resp = client.post(
                "/api/admin/placement-management/drives",
                json={
                    "company_id": company_id,
                    "job_title": "Junior Backend Developer",
                    "location": "Pune",
                    "salary_package": "10 LPA",
                    "eligible_courses": ["B.Tech"],
                    "eligible_graduation_years": [2026],
                    "min_profile_completion_pct": 80,
                    "require_resume": True,
                    "required_skills": ["Python", "FastAPI"],
                    "application_deadline": "2027-06-30T23:59:59+00:00",
                },
            )
            self.assertEqual(drive_resp.status_code, 201)
            drive_id = drive_resp.json()["data"]["id"]

            # Only eligible student (Aarav) received notification — not Riya
            notifs = store["student_notifications"]
            self.assertEqual(len(notifs), 1)
            self.assertEqual(notifs[0]["profile_id"], PROF_ELIGIBLE)
            self.assertEqual(
                notifs[0]["action_url"], f"/placement-opportunities?drive={drive_id}"
            )
            self.assertIn("Nimbus Tech", notifs[0]["title"])
            self.assertIn("Junior Backend Developer", notifs[0]["title"])
            self.assertIn("Eligibility: Eligible", notifs[0]["message"])
            self.assertIn("Jun 30, 2027", notifs[0]["message"])
            self.assertEqual(
                notifs[0]["dedupe_key"], f"placement_drive_published:{drive_id}"
            )
            notif_id = notifs[0]["id"]

            # Close & reopen drive -> dedupe_key prevents duplicate notification!
            client.patch(
                f"/api/admin/placement-management/drives/{drive_id}/status",
                json={"status": "Closed"},
            )
            client.patch(
                f"/api/admin/placement-management/drives/{drive_id}/status",
                json={"status": "Open"},
            )
            self.assertEqual(len(store["student_notifications"]), 1)

            # Student marks placement notification as read & confirms it remains in history
            app.dependency_overrides[get_current_user] = _eligible_student
            read_resp = client.patch(f"/api/notifications/{notif_id}/read")
            self.assertEqual(read_resp.status_code, 200)
            self.assertTrue(read_resp.json()["data"]["is_read"])

            # Deep-link detail endpoint returns exact drive details
            detail_resp = client.get(f"/api/placements/drives/{drive_id}")
            self.assertEqual(detail_resp.status_code, 200)
            self.assertEqual(detail_resp.json()["data"]["id"], drive_id)
            self.assertEqual(
                detail_resp.json()["data"]["company"]["name"], "Nimbus Tech"
            )

            # 2. Eligible student views open drives & applies
            app.dependency_overrides[get_current_user] = _eligible_student
            drives_list = client.get("/api/placements/drives")
            self.assertEqual(drives_list.status_code, 200)
            items = drives_list.json()["data"]
            self.assertEqual(len(items), 1)
            self.assertTrue(items[0]["eligibility"]["is_eligible"])
            self.assertEqual(items[0]["company"]["name"], "Nimbus Tech")
            self.assertFalse(items[0]["already_applied"])

            apply_resp = client.post(f"/api/placements/drives/{drive_id}/apply")
            self.assertEqual(apply_resp.status_code, 201)
            app_data = apply_resp.json()["data"]
            app_id = app_data["id"]
            self.assertEqual(app_data["status"], "Applied")
            self.assertEqual(len(app_data["status_history"]), 1)

            # Duplicate apply -> 409
            dup = client.post(f"/api/placements/drives/{drive_id}/apply")
            self.assertEqual(dup.status_code, 409)

            # 3. Ineligible student views open drives & is blocked from applying (403)
            app.dependency_overrides[get_current_user] = _ineligible_student
            riya_drives = client.get("/api/placements/drives").json()["data"]
            self.assertFalse(riya_drives[0]["eligibility"]["is_eligible"])
            self.assertTrue(len(riya_drives[0]["eligibility"]["unmet_criteria"]) >= 4)

            riya_apply = client.post(f"/api/placements/drives/{drive_id}/apply")
            self.assertEqual(riya_apply.status_code, 403)

            # Riya sees 0 applications (cannot see Aarav's application)
            riya_apps = client.get("/api/placements/applications/me").json()["data"]
            self.assertEqual(len(riya_apps), 0)

            # 4. Admin updates Aarav's status to Shortlisted -> Aarav sees updated status & history
            app.dependency_overrides[get_current_user] = _admin_user
            st_update = client.patch(
                f"/api/admin/placement-management/applications/{app_id}/status",
                json={"status": "Shortlisted", "note": "Strong Python skills"},
            )
            self.assertEqual(st_update.status_code, 200)

            app.dependency_overrides[get_current_user] = _eligible_student
            aarav_apps = client.get("/api/placements/applications/me").json()["data"]
            self.assertEqual(len(aarav_apps), 1)
            self.assertEqual(aarav_apps[0]["status"], "Shortlisted")
            self.assertEqual(len(aarav_apps[0]["status_history"]), 2)

            # Verify application status notification is separate from drive announcement
            status_notifs = [
                n
                for n in store["student_notifications"]
                if str(n.get("dedupe_key") or "").startswith("placement_app_status:")
            ]
            self.assertEqual(len(status_notifs), 1)
            self.assertEqual(
                status_notifs[0]["action_url"],
                "/placement-opportunities?tab=applications",
            )

            # 5. Admin edits Open drive (adds BCA alias / course) -> newly matching student notified without duplicating Aarav
            app.dependency_overrides[get_current_user] = _admin_user
            edit_resp = client.patch(
                f"/api/admin/placement-management/drives/{drive_id}",
                json={
                    "eligible_courses": ["B.Tech", "BCA"],
                    "eligible_graduation_years": [2026, 2028],
                    "min_profile_completion_pct": 0,
                    "require_resume": False,
                    "required_skills": [],
                },
            )
            self.assertEqual(edit_resp.status_code, 200)

            # Aarav still has only 1 publish notification (deduped)
            aarav_pub_notifs = [
                n
                for n in store["student_notifications"]
                if n["profile_id"] == PROF_ELIGIBLE
                and n.get("dedupe_key") == f"placement_drive_published:{drive_id}"
            ]
            self.assertEqual(len(aarav_pub_notifs), 1)

            # 6. Admin closes drive -> detail still viewable via notification link, but apply blocked (400)
            client.patch(
                f"/api/admin/placement-management/drives/{drive_id}/status",
                json={"status": "Closed"},
            )
            app.dependency_overrides[get_current_user] = _eligible_student
            closed_detail = client.get(f"/api/placements/drives/{drive_id}")
            self.assertEqual(closed_detail.status_code, 200)
            self.assertEqual(closed_detail.json()["data"]["status"], "Closed")
            blocked_apply = client.post(f"/api/placements/drives/{drive_id}/apply")
            self.assertEqual(blocked_apply.status_code, 400)

    def test_course_alias_normalization_and_notification_type_filtering(self):
        client = TestClient(app)
        store = _initial_store()
        # Give Riya "bachelor of computer application", 2028, no resume, skill React
        store["student_profiles"][1]["course"] = "bachelor of computer application"
        store["student_profiles"][1]["graduation_year"] = 2028
        store["student_skills"].append({"profile_id": PROF_INELIGIBLE, "skill_name": "React"})
        # Add an achievement notification for Riya as well
        store["student_notifications"].append(
            {
                "id": str(uuid4()),
                "profile_id": PROF_INELIGIBLE,
                "notification_type": "achievement",
                "title": "Profile Complete",
                "message": "100%",
                "action_url": "/achievements",
                "dedupe_key": "achievement:profile_complete",
                "is_read": False,
                "read_at": None,
                "created_at": "2026-12-17T10:00:00+00:00",
            }
        )
        fake_sb = _FakeSupabase(store)

        with (
            patch.object(admin_placement_service, "supabase", fake_sb),
            patch.object(student_placement_service, "supabase", fake_sb),
            patch.object(notification_service, "supabase", fake_sb),
        ):
            app.dependency_overrides[get_current_user] = _admin_user
            comp = client.post(
                "/api/admin/placement-management/companies",
                json={"name": "Microsoft"},
            )
            company_id = comp.json()["data"]["id"]

            # Drive specifies "BCA" while student profile stores "bachelor of computer application"
            drive_resp = client.post(
                "/api/admin/placement-management/drives",
                json={
                    "company_id": company_id,
                    "job_title": "Frontend Intern",
                    "eligible_courses": ["BCA"],
                    "eligible_graduation_years": [2028],
                    "required_skills": ["React"],
                    "require_resume": False,
                },
            )
            self.assertEqual(drive_resp.status_code, 201)

            # Riya receives placement notification and GET /api/notifications/me?notification_type=application returns it
            app.dependency_overrides[get_current_user] = _ineligible_student
            filtered = client.get("/api/notifications/me?notification_type=application")
            self.assertEqual(filtered.status_code, 200)
            payload = filtered.json()["data"]
            self.assertEqual(payload["total_count"], 2)
            self.assertEqual(payload["unread_count"], 2)
            self.assertEqual(len(payload["notifications"]), 1)
            self.assertIn("Microsoft", payload["notifications"][0]["title"])


if __name__ == "__main__":
    unittest.main()
