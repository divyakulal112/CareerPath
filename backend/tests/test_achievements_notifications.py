"""Unit and route tests for CareerMind Achievements & Notifications backend."""

from datetime import date
import unittest
from unittest.mock import MagicMock, patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, require_student
from app.main import app
from app.schemas.notifications import validate_internal_action_url
from app.services import achievement_service, notification_service


def _make_exec_result(data):
    res = MagicMock()
    res.data = data
    return res


class _FakeTableQuery:
    """Minimal chainable Supabase query stub for unit testing services deterministically."""

    def __init__(self, handler, table_name):
        self._handler = handler
        self._table = table_name
        self._op = "select"
        self._payload = None
        self._filters = {}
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

    def delete(self):
        self._op = "delete"
        return self

    def eq(self, col, val):
        self._filters[col] = val
        return self

    def in_(self, col, vals):
        self._filters[col] = list(vals)
        return self

    def order(self, *_args, **_kwargs):
        return self

    def limit(self, count, *_args, **_kwargs):
        self._limit = count
        return self

    def execute(self):
        res = self._handler(self._table, self._op, self._filters, self._payload)
        if self._op == "select" and self._limit is not None and isinstance(res.data, list):
            return _make_exec_result(res.data[: self._limit])
        return res


class _FakeSupabase:
    def __init__(self, handler):
        self._handler = handler

    def table(self, name):
        return _FakeTableQuery(self._handler, name)


class TestAchievementsAndNotifications(unittest.TestCase):
    def setUp(self):
        self.student = AuthenticatedUser(
            id="user-student-1",
            email="student@example.com",
            full_name="Test Student",
            role="student",
        )

    def test_action_url_validation_allows_only_internal_relative_routes(self):
        self.assertEqual(validate_internal_action_url("/achievements"), "/achievements")
        self.assertEqual(validate_internal_action_url("/learning-roadmap"), "/learning-roadmap")
        self.assertIsNone(validate_internal_action_url("   "))
        for bad in (
            "https://evil.example/phish",
            "http://evil.example",
            "//evil.example/path",
            "javascript:alert(1)",
            "achievements",
        ):
            with self.assertRaises(ValueError):
                validate_internal_action_url(bad)

    def test_achievements_student_without_profile_returns_zero_progress(self):
        def handler(table, op, filters, payload):
            if table == "student_profiles":
                return _make_exec_result([])
            raise AssertionError(f"Unexpected query on {table}")

        with patch.object(achievement_service, "supabase", _FakeSupabase(handler)):
            res = achievement_service.get_my_achievements(self.student)

        self.assertEqual(res.summary.total_count, 18)
        self.assertEqual(res.summary.unlocked_count, 0)
        self.assertEqual(res.summary.in_progress_count, 18)
        self.assertEqual(res.summary.completion_percent, 0)

    def test_achievements_calculation_unlocks_and_prevents_duplicates(self):
        inserted_achievements = []
        created_notifications = []

        def handler(table, op, filters, payload):
            if table == "student_profiles":
                return _make_exec_result([
                    {
                        "id": "prof-1",
                        "full_name": "Divya",
                        "course": "B.Tech",
                        "specialization": "CS",
                        "graduation_year": 2026,
                        "target_role": "Backend Developer",
                        "interests": ["APIs"],
                    }
                ])
            if table == "student_achievements" and op == "select":
                # Pretend first_skill was already unlocked earlier
                return _make_exec_result([
                    {
                        "achievement_key": "first_skill",
                        "unlocked_at": "2026-12-01T00:00:00+00:00",
                        "metadata": {"current_value": 1, "target_value": 1},
                    }
                ])
            if table == "student_achievements" and op == "insert":
                if payload["achievement_key"] == "profile_complete":
                    # Simulate concurrent 23505 duplicate key error -> must stay idempotent
                    raise RuntimeError("duplicate key value violates unique constraint (23505)")
                inserted_achievements.append(payload["achievement_key"])
                return _make_exec_result([payload])
            if table == "student_skills":
                return _make_exec_result([
                    {"category": "Technical", "proficiency": "Advanced"},
                    {"category": "Soft Skills", "proficiency": "Intermediate"},
                    {"category": "Tools & Technologies", "proficiency": "Beginner"},
                    {"category": "Technical", "proficiency": "Intermediate"},
                    {"category": "Technical", "proficiency": "Beginner"},
                ])
            if table == "career_goals":
                return _make_exec_result([{"id": "g1", "status": "In Progress"}])
            if table == "roadmap_tasks":
                return _make_exec_result([
                    {"goal_id": "g1", "status": "Completed"},
                    {"goal_id": "g1", "status": "Completed"},
                ])
            if table == "resumes":
                return _make_exec_result([{"id": "r1"}])
            if table == "resume_analyses":
                return _make_exec_result([{"id": "ra1"}])
            if table == "student_applications":
                return _make_exec_result([
                    {"status": "Saved"},
                    {"status": "Interview"},
                ])
            if table == "interview_sessions":
                return _make_exec_result([
                    {"status": "Completed", "interview_type": "Technical"},
                    {"status": "Completed", "interview_type": "HR"},
                ])
            return _make_exec_result([])

        def fake_notify(**kwargs):
            created_notifications.append(kwargs["dedupe_key"])
            return None

        with patch.object(achievement_service, "supabase", _FakeSupabase(handler)), patch.object(
            achievement_service, "create_notification_safe", side_effect=fake_notify
        ):
            res = achievement_service.get_my_achievements(self.student)

        by_key = {a.achievement_key: a for a in res.all_achievements}
        # Unlocked checks
        self.assertTrue(by_key["profile_complete"].unlocked)
        self.assertTrue(by_key["first_skill"].unlocked)
        self.assertFalse(by_key["first_skill"].newly_unlocked)  # already unlocked previously
        self.assertTrue(by_key["five_skills"].unlocked)
        self.assertTrue(by_key["all_skill_categories"].unlocked)
        self.assertTrue(by_key["advanced_skill"].unlocked)
        self.assertTrue(by_key["first_career_goal"].unlocked)
        self.assertTrue(by_key["first_roadmap_task"].unlocked)
        self.assertTrue(by_key["goal_achieved"].unlocked)  # 2/2 tasks Completed
        self.assertTrue(by_key["resume_uploaded"].unlocked)
        self.assertTrue(by_key["resume_analyzed"].unlocked)
        self.assertTrue(by_key["first_opportunity_saved"].unlocked)
        self.assertTrue(by_key["application_submitted"].unlocked)
        self.assertTrue(by_key["interview_stage_reached"].unlocked)
        self.assertTrue(by_key["first_mock_interview"].unlocked)
        self.assertTrue(by_key["multi_format_interviews"].unlocked)

        # Still in-progress checks
        self.assertFalse(by_key["five_roadmap_tasks"].unlocked)
        self.assertEqual(by_key["five_roadmap_tasks"].current_value, 2)
        self.assertEqual(by_key["five_roadmap_tasks"].progress_percent, 40)
        self.assertFalse(by_key["offer_received"].unlocked)
        self.assertFalse(by_key["three_mock_interviews"].unlocked)
        self.assertEqual(by_key["three_mock_interviews"].current_value, 2)

        # Already-existing key was NOT re-inserted; notifications emitted only for new inserts
        self.assertNotIn("first_skill", inserted_achievements)
        self.assertIn("five_skills", inserted_achievements)
        self.assertIn("achievement:five_skills", created_notifications)

    def test_missing_table_pgrst205_returns_503(self):
        def handler(table, op, filters, payload):
            if table == "student_profiles":
                return _make_exec_result([{"id": "prof-1"}])
            raise RuntimeError("PGRST205: Could not find the table 'public.student_achievements'")

        with patch.object(achievement_service, "supabase", _FakeSupabase(handler)):
            with self.assertRaises(HTTPException) as ctx:
                achievement_service.get_my_achievements(self.student)
        self.assertEqual(ctx.exception.status_code, 503)
        self.assertIn("achievements_notifications_tables.sql", ctx.exception.detail)

        with patch.object(notification_service, "supabase", _FakeSupabase(handler)):
            with self.assertRaises(HTTPException) as ctx2:
                notification_service.list_my_notifications(self.student)
        self.assertEqual(ctx2.exception.status_code, 503)

    def test_notifications_list_unread_mark_read_read_all_and_delete(self):
        rows = [
            {
                "id": "11111111-1111-1111-1111-111111111111",
                "profile_id": "prof-1",
                "notification_type": "achievement",
                "title": "Unlocked",
                "message": "Nice work",
                "action_url": "/achievements",
                "dedupe_key": "achievement:first_skill",
                "is_read": False,
                "read_at": None,
                "created_at": "2026-12-17T10:00:00+00:00",
            },
            {
                "id": "22222222-2222-2222-2222-222222222222",
                "profile_id": "prof-1",
                "notification_type": "deadline",
                "title": "Goal soon",
                "message": "Due in 2 days",
                "action_url": "/learning-roadmap",
                "dedupe_key": "deadline:goal:g1:2026-12-19:upcoming",
                "is_read": True,
                "read_at": "2026-12-17T09:00:00+00:00",
                "created_at": "2026-12-17T08:00:00+00:00",
            },
        ]

        def handler(table, op, filters, payload):
            if table == "student_profiles":
                return _make_exec_result([{"id": "prof-1"}])
            if table == "student_notifications":
                if op == "select":
                    matched = [
                        r for r in rows
                        if all(r.get(k) == v for k, v in filters.items())
                    ]
                    return _make_exec_result(matched)
                if op == "update":
                    updated = []
                    for r in rows:
                        if "id" in filters and r["id"] != filters["id"]:
                            continue
                        if "is_read" in filters and r["is_read"] != filters["is_read"]:
                            continue
                        r.update(payload)
                        updated.append(dict(r))
                    return _make_exec_result(updated)
                if op == "delete":
                    rows[:] = [r for r in rows if r["id"] != filters["id"]]
                    return _make_exec_result([])
            return _make_exec_result([])

        with patch.object(notification_service, "supabase", _FakeSupabase(handler)), patch.object(
            notification_service, "sync_deadline_notifications", return_value=0
        ):
            feed = notification_service.list_my_notifications(self.student)
            self.assertEqual(feed.total_count, 2)
            self.assertEqual(feed.unread_count, 1)

            unread_feed = notification_service.list_my_notifications(
                self.student, unread_only=True
            )
            self.assertEqual(len(unread_feed.notifications), 1)

            # Mark single read
            updated = notification_service.mark_notification_read(
                self.student, "11111111-1111-1111-1111-111111111111"
            )
            self.assertTrue(updated.is_read)

            # Cross-student / missing notification returns 404
            with self.assertRaises(HTTPException) as ctx404:
                notification_service.mark_notification_read(
                    self.student, "99999999-9999-9999-9999-999999999999"
                )
            self.assertEqual(ctx404.exception.status_code, 404)

            # Read-all
            upd_cnt, remaining = notification_service.mark_all_notifications_read(self.student)
            self.assertEqual(upd_cnt, 0)
            self.assertEqual(remaining, 0)

            # Delete owned
            deleted = notification_service.delete_notification(
                self.student, "11111111-1111-1111-1111-111111111111"
            )
            self.assertEqual(deleted, "11111111-1111-1111-1111-111111111111")
            self.assertEqual(len(rows), 1)

    def test_deadline_reminder_deduplication(self):
        seen_keys = set()

        def handler(table, op, filters, payload):
            if table == "career_goals":
                return _make_exec_result([
                    {
                        "id": "goal-1",
                        "target_role": "Backend Developer",
                        "target_date": "2026-12-20",
                        "status": "In Progress",
                    }
                ])
            if table == "student_applications":
                return _make_exec_result([
                    {
                        "id": "app-1",
                        "title": "Backend Intern",
                        "company": "Acme",
                        "status": "Saved",
                        "deadline_date": "2026-12-19",
                    }
                ])
            if table == "student_notifications" and op == "insert":
                dk = payload["dedupe_key"]
                if dk in seen_keys:
                    raise RuntimeError("duplicate key value violates unique constraint (23505)")
                seen_keys.add(dk)
                return _make_exec_result([{**payload, "id": f"n-{len(seen_keys)}"}])
            return _make_exec_result([])

        with patch.object(notification_service, "supabase", _FakeSupabase(handler)):
            first_run = notification_service.sync_deadline_notifications(
                "prof-1", today=date(2026, 12, 17)
            )
            second_run = notification_service.sync_deadline_notifications(
                "prof-1", today=date(2026, 12, 17)
            )
        self.assertEqual(first_run, 2)
        self.assertEqual(second_run, 0)

    def test_notifications_student_without_profile(self):
        def handler(table, op, filters, payload):
            return _make_exec_result([])

        with patch.object(notification_service, "supabase", _FakeSupabase(handler)):
            feed = notification_service.list_my_notifications(self.student)
            self.assertEqual(feed.notifications, [])
            self.assertEqual(feed.unread_count, 0)
            upd, rem = notification_service.mark_all_notifications_read(self.student)
            self.assertEqual((upd, rem), (0, 0))

    def test_routes_require_student_authentication(self):
        client = TestClient(app)
        self.assertEqual(client.get("/api/achievements/me").status_code, 401)
        self.assertEqual(client.get("/api/notifications/me").status_code, 401)
        self.assertEqual(client.patch("/api/notifications/read-all").status_code, 401)
        self.assertEqual(
            client.patch(
                "/api/notifications/11111111-1111-1111-1111-111111111111/read"
            ).status_code,
            401,
        )
        self.assertEqual(
            client.delete(
                "/api/notifications/11111111-1111-1111-1111-111111111111"
            ).status_code,
            401,
        )
        # Ensure no manual unlock endpoint exists
        self.assertEqual(client.post("/api/achievements/unlock").status_code, 404)

    def test_notification_counts_filters_pagination_and_ownership_isolation(self):
        # Student 1 (prof-1): 12 notifications total (newest 4 are READ, older 8 are UNREAD)
        # Student 2 (prof-2): 3 unread notifications that must NEVER leak into Student 1's counts or list
        rows = []
        for idx in range(1, 13):
            is_read = idx <= 4  # newest 4 are read; items 5..12 (8 items) are unread
            n_type = "deadline" if idx % 3 == 0 else "achievement"
            rows.append(
                {
                    "id": f"00000000-0000-0000-0000-{idx:012d}",
                    "profile_id": "prof-1",
                    "notification_type": n_type,
                    "title": f"Notif {idx}",
                    "message": f"Message {idx}",
                    "action_url": "/achievements",
                    "dedupe_key": f"k-{idx}",
                    "is_read": is_read,
                    "read_at": "2026-12-17T09:00:00+00:00" if is_read else None,
                    "created_at": f"2026-12-17T{20 - idx:02d}:00:00+00:00",
                }
            )
        for idx in range(1, 4):
            rows.append(
                {
                    "id": f"99999999-0000-0000-0000-{idx:012d}",
                    "profile_id": "prof-2",
                    "notification_type": "achievement",
                    "title": f"Other Student {idx}",
                    "message": "Private",
                    "action_url": "/achievements",
                    "dedupe_key": f"other-{idx}",
                    "is_read": False,
                    "read_at": None,
                    "created_at": "2026-12-17T23:00:00+00:00",
                }
            )

        def handler(table, op, filters, payload):
            if table == "student_profiles":
                if filters.get("user_id") == self.student.id:
                    return _make_exec_result([{"id": "prof-1"}])
                return _make_exec_result([])
            if table == "student_notifications" and op == "select":
                matched = [
                    r for r in rows
                    if all(r.get(k) == v for k, v in filters.items())
                ]
                return _make_exec_result(matched)
            return _make_exec_result([])

        with patch.object(notification_service, "supabase", _FakeSupabase(handler)), patch.object(
            notification_service, "sync_deadline_notifications", return_value=0
        ):
            # 1. Topbar preview with limit=5: returns 5 items, but true total=12 and unread=8
            preview = notification_service.list_my_notifications(self.student, limit=5)
            self.assertEqual(len(preview.notifications), 5)
            self.assertEqual(preview.total_count, 12)
            self.assertEqual(preview.unread_count, 8)
            self.assertTrue(all(n.profile_id == "prof-1" for n in preview.notifications))

            # 2. Unread filter with limit=5: includes older unread items (#5..#9), not truncated by first 5 overall
            unread_page = notification_service.list_my_notifications(
                self.student, unread_only=True, limit=5
            )
            self.assertEqual(len(unread_page.notifications), 5)
            self.assertTrue(all(not n.is_read for n in unread_page.notifications))
            self.assertEqual(
                [n.title for n in unread_page.notifications],
                ["Notif 5", "Notif 6", "Notif 7", "Notif 8", "Notif 9"],
            )
            self.assertEqual(unread_page.total_count, 12)
            self.assertEqual(unread_page.unread_count, 8)

            # 3. Notification type filter ('deadline' = items 3, 6, 9, 12 -> 4 items)
            deadlines = notification_service.list_my_notifications(
                self.student, notification_type="deadline", limit=5
            )
            self.assertEqual(len(deadlines.notifications), 4)
            self.assertTrue(
                all(n.notification_type == "deadline" for n in deadlines.notifications)
            )
            self.assertEqual(deadlines.total_count, 12)
            self.assertEqual(deadlines.unread_count, 8)

            # 4. Different limit (limit=2) does NOT change summary counts
            tiny = notification_service.list_my_notifications(self.student, limit=2)
            self.assertEqual(len(tiny.notifications), 2)
            self.assertEqual(tiny.total_count, 12)
            self.assertEqual(tiny.unread_count, 8)


if __name__ == "__main__":
    unittest.main()
