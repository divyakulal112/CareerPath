"""Comprehensive tests for Phase 6 Training & Event Management (Admin + Student + Notifications)."""

import unittest
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.main import app
from app.services import notification_service, training_event_service


USER_BCA = "user-student-bca"
USER_BTECH = "user-student-btech"
PROF_BCA = "11111111-1111-1111-1111-111111111111"
PROF_BTECH = "22222222-2222-2222-2222-222222222222"


def _bca_student() -> AuthenticatedUser:
    return AuthenticatedUser(
        id=USER_BCA,
        email="bca@college.edu",
        full_name="Ananya Sharma",
        role="student",
    )


def _btech_student() -> AuthenticatedUser:
    return AuthenticatedUser(
        id=USER_BTECH,
        email="btech@college.edu",
        full_name="Rohan Verma",
        role="student",
    )


def _admin_user() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-admin-1",
        email="admin@college.edu",
        full_name="Training Coordinator",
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
            if self._name == "student_notifications" and item.get("dedupe_key"):
                for existing in rows:
                    if (
                        existing.get("profile_id") == item.get("profile_id")
                        and existing.get("dedupe_key") == item.get("dedupe_key")
                    ):
                        raise RuntimeError("23505 duplicate key")
            item.setdefault("id", str(uuid4()))
            item.setdefault("created_at", "2026-12-18T00:30:00+00:00")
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
                "id": PROF_BCA,
                "user_id": USER_BCA,
                "full_name": "Ananya Sharma",
                "course": "bachelor of computer application",
                "specialization": "Software",
                "graduation_year": 2028,
                "created_at": "2026-12-01T10:00:00+00:00",
            },
            {
                "id": PROF_BTECH,
                "user_id": USER_BTECH,
                "full_name": "Rohan Verma",
                "course": "B.Tech",
                "specialization": "CS",
                "graduation_year": 2027,
                "created_at": "2026-12-02T10:00:00+00:00",
            },
        ],
        "student_notifications": [],
        "training_events": [],
        "training_event_registrations": [],
    }


class TestTrainingAndEventManagement(unittest.TestCase):
    def tearDown(self):
        app.dependency_overrides.clear()

    def test_role_isolation_admin_and_student_endpoints(self):
        client = TestClient(app)
        # Unauthenticated -> 401
        self.assertEqual(client.get("/api/admin/training-events/dashboard").status_code, 401)
        self.assertEqual(client.get("/api/training-events").status_code, 401)

        # Student cannot access admin endpoints -> 403
        app.dependency_overrides[get_current_user] = _bca_student
        self.assertEqual(client.get("/api/admin/training-events/dashboard").status_code, 403)
        self.assertEqual(client.post("/api/admin/training-events", json={}).status_code, 403)
        fake_reg_id = str(uuid4())
        self.assertEqual(
            client.patch(
                f"/api/admin/training-events/registrations/{fake_reg_id}/attendance",
                json={"attendance_status": "Present"},
            ).status_code,
            403,
        )

        # Admin cannot access student-only endpoints -> 403
        app.dependency_overrides[get_current_user] = _admin_user
        self.assertEqual(client.get("/api/training-events").status_code, 403)
        self.assertEqual(client.get("/api/training-events/registrations/me").status_code, 403)

    def test_full_event_lifecycle_notifications_capacity_deadline_cancel_attendance_and_reports(self):
        client = TestClient(app)
        store = _initial_store()
        fake_sb = _FakeSupabase(store)

        with (
            patch.object(training_event_service, "supabase", fake_sb),
            patch.object(notification_service, "supabase", fake_sb),
        ):
            # 1. Admin creates Draft event targeted only at BCA (not visible to students yet)
            app.dependency_overrides[get_current_user] = _admin_user
            draft_resp = client.post(
                "/api/admin/training-events",
                json={
                    "title": "System Design Workshop",
                    "description": "Hands-on scalability session",
                    "category": "Technical Training",
                    "speaker": "Priya Nair",
                    "event_date": "2027-02-15",
                    "start_time": "10:00:00",
                    "end_time": "12:00:00",
                    "venue_or_link": "Auditorium A",
                    "max_capacity": 1,
                    "registration_deadline": "2027-02-14T23:59:59+00:00",
                    "requires_approval": True,
                    "target_all_students": False,
                    "target_courses": ["BCA"],
                    "status": "Draft",
                },
            )
            self.assertEqual(draft_resp.status_code, 201)
            event_id = draft_resp.json()["data"]["id"]
            self.assertEqual(len(store["student_notifications"]), 0)

            # Student cannot see Draft event
            app.dependency_overrides[get_current_user] = _bca_student
            self.assertEqual(len(client.get("/api/training-events").json()["data"]), 0)
            self.assertEqual(client.get(f"/api/training-events/{event_id}").status_code, 404)

            # 2. Admin publishes event -> ONLY BCA student receives deduplicated notification
            app.dependency_overrides[get_current_user] = _admin_user
            pub_resp = client.patch(
                f"/api/admin/training-events/{event_id}/status",
                json={"status": "Published"},
            )
            self.assertEqual(pub_resp.status_code, 200)
            self.assertEqual(len(store["student_notifications"]), 1)
            notif = store["student_notifications"][0]
            self.assertEqual(notif["profile_id"], PROF_BCA)
            self.assertEqual(notif["action_url"], f"/training-events?event={event_id}")
            self.assertEqual(notif["dedupe_key"], f"training_event_published:{event_id}")

            # Re-saving event does NOT create duplicate notification
            client.patch(f"/api/admin/training-events/{event_id}", json={"speaker": "Priya Nair"})
            self.assertEqual(len(store["student_notifications"]), 1)

            # 3. Non-target B.Tech student sees event as Not Eligible and cannot register (403)
            app.dependency_overrides[get_current_user] = _btech_student
            btech_events = client.get("/api/training-events").json()["data"]
            self.assertFalse(btech_events[0]["eligibility"]["is_eligible"])
            self.assertEqual(
                client.post(f"/api/training-events/{event_id}/register").status_code,
                403,
            )

            # 4. BCA student registers (Pending due to requires_approval=True); duplicate blocked (409)
            app.dependency_overrides[get_current_user] = _bca_student
            reg_resp = client.post(f"/api/training-events/{event_id}/register")
            self.assertEqual(reg_resp.status_code, 201)
            reg_id = reg_resp.json()["data"]["id"]
            self.assertEqual(reg_resp.json()["data"]["registration_status"], "Pending")
            self.assertEqual(
                client.post(f"/api/training-events/{event_id}/register").status_code,
                409,
            )

            # 5. Admin broadens audience to All Students, tries capacity=1 enforcement for B.Tech student (400!)
            app.dependency_overrides[get_current_user] = _admin_user
            client.patch(
                f"/api/admin/training-events/{event_id}",
                json={"target_all_students": True},
            )
            # Both students have at most 1 notification each
            self.assertEqual(len(store["student_notifications"]), 2)

            app.dependency_overrides[get_current_user] = _btech_student
            cap_block = client.post(f"/api/training-events/{event_id}/register")
            self.assertEqual(cap_block.status_code, 400)
            self.assertIn("capacity", cap_block.json()["error"]["message"].lower())

            # 6. BCA student cancels, freeing capacity -> B.Tech registers, then BCA re-registers after admin raises capacity
            app.dependency_overrides[get_current_user] = _bca_student
            cancel_resp = client.patch(f"/api/training-events/{event_id}/cancel")
            self.assertEqual(cancel_resp.status_code, 200)
            self.assertEqual(cancel_resp.json()["data"]["registration_status"], "Cancelled")

            # Now B.Tech can take the 1 seat
            app.dependency_overrides[get_current_user] = _btech_student
            btech_reg = client.post(f"/api/training-events/{event_id}/register")
            self.assertEqual(btech_reg.status_code, 201)
            btech_reg_id = btech_reg.json()["data"]["id"]

            # B.Tech cannot see BCA's registration in own list
            my_regs_btech = client.get("/api/training-events/registrations/me").json()["data"]
            self.assertEqual(len(my_regs_btech), 1)
            self.assertEqual(my_regs_btech[0]["id"], btech_reg_id)

            # 7. Admin approves B.Tech -> triggers deduplicated approval notification & unlocks attendance marking
            app.dependency_overrides[get_current_user] = _admin_user
            # Marking attendance while still Pending is blocked (400)
            self.assertEqual(
                client.patch(
                    f"/api/admin/training-events/registrations/{btech_reg_id}/attendance",
                    json={"attendance_status": "Present"},
                ).status_code,
                400,
            )

            approve_resp = client.patch(
                f"/api/admin/training-events/registrations/{btech_reg_id}/decision",
                json={"registration_status": "Approved"},
            )
            self.assertEqual(approve_resp.status_code, 200)
            self.assertEqual(approve_resp.json()["data"]["registration_status"], "Approved")

            # Attendance marked Present with timestamp & admin ID
            att_resp = client.patch(
                f"/api/admin/training-events/registrations/{btech_reg_id}/attendance",
                json={"attendance_status": "Present"},
            )
            self.assertEqual(att_resp.status_code, 200)
            self.assertEqual(att_resp.json()["data"]["attendance_status"], "Present")
            self.assertTrue(att_resp.json()["data"]["attendance_marked_at"])

            # 8. Dashboard, reports, and CSV export reflect exact real counts
            dash = client.get("/api/admin/training-events/dashboard").json()["data"]
            self.assertEqual(dash["total_events"], 1)
            self.assertEqual(dash["total_registrations"], 1)
            self.assertEqual(dash["total_present"], 1)
            self.assertEqual(dash["attendance_rate_pct"], 100)

            csv_resp = client.get(f"/api/admin/training-events/reports/export?event_id={event_id}")
            self.assertEqual(csv_resp.status_code, 200)
            self.assertIn("text/csv", csv_resp.headers.get("content-type", ""))
            self.assertIn("Rohan Verma", csv_resp.text)
            self.assertIn("Present", csv_resp.text)

            # 9. Verify passed registration deadline blocks new registration
            app.dependency_overrides[get_current_user] = _admin_user
            client.patch(
                f"/api/admin/training-events/{event_id}",
                json={
                    "max_capacity": 10,
                    "registration_deadline": "2020-01-01T00:00:00+00:00",
                },
            )
            app.dependency_overrides[get_current_user] = _bca_student
            dl_block = client.post(f"/api/training-events/{event_id}/register")
            self.assertEqual(dl_block.status_code, 400)
            self.assertIn("deadline", dl_block.json()["error"]["message"].lower())


if __name__ == "__main__":
    unittest.main()
