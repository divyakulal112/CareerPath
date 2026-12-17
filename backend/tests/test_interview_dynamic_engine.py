"""Unit tests for dynamic Mock Interview question validation, anti-duplication, and schemas."""

import unittest
from unittest.mock import MagicMock, patch

from app.schemas.interviews import (
    GeminiNextQuestionDecision,
    InterviewAnswerFeedback,
    InterviewSessionCreate,
)
from app.services.interview_service import (
    _is_duplicate_question,
    _pick_non_repeating_fallback,
    _validate_generated_question,
)


class TestInterviewQuestionValidation(unittest.TestCase):
    def test_accepts_well_formed_single_question(self):
        q = (
            "Thanks for walking through your REST API work. "
            "When traffic spikes on your orders endpoint, how would you identify whether the bottleneck is in SQL queries or serialization?"
        )
        ok, reason = _validate_generated_question(q, session_questions=[], recent_questions=[])
        self.assertTrue(ok)
        self.assertIsNone(reason)

    def test_rejects_multiple_stacked_questions(self):
        q = "How do you index a Postgres table? Also, how would you shard it across regions?"
        ok, reason = _validate_generated_question(q, session_questions=[], recent_questions=[])
        self.assertFalse(ok)
        self.assertIn("ONE question", reason or "")

    def test_rejects_missing_question_mark(self):
        q = "Tell me about a time you solved a difficult debugging problem in production."
        ok, reason = _validate_generated_question(q, session_questions=[], recent_questions=[])
        self.assertFalse(ok)
        self.assertIn("?", reason or "")

    def test_rejects_evaluation_meta_leakage(self):
        q = "Evaluation: Good answer. Relevance: High. Now what database would you pick?"
        ok, reason = _validate_generated_question(q, session_questions=[], recent_questions=[])
        self.assertFalse(ok)
        self.assertIn("leaked", (reason or "").lower())

    def test_detects_exact_and_near_duplicate_questions(self):
        existing = [
            "How do you diagnose and resolve a difficult performance bottleneck in a backend API?"
        ]
        near_dup = "How would you diagnose and fix a difficult performance bottleneck in a backend API?"
        distinct = "Imagine two product stakeholders disagree on sprint priorities—how would you align them?"

        self.assertTrue(_is_duplicate_question(existing[0], existing))
        self.assertTrue(_is_duplicate_question(near_dup, existing))
        self.assertFalse(_is_duplicate_question(distinct, existing))

    def test_rejects_recent_prior_session_repeat(self):
        recent = [
            "Walk me through a time you handled an ambiguous requirement under a tight deadline?"
        ]
        repeat = "Can you walk me through a time you handled an ambiguous requirement under a tight deadline?"
        ok, reason = _validate_generated_question(
            repeat, session_questions=[], recent_questions=recent
        )
        self.assertFalse(ok)
        self.assertIn("recent prior session", (reason or "").lower())

    def test_managerial_interview_type_schema_and_fallback(self):
        payload = InterviewSessionCreate(
            target_role="Engineering Manager",
            interview_type="Managerial",
            difficulty="Advanced",
            persona="Hiring Manager",
            question_count=5,
        )
        self.assertEqual(payload.interview_type, "Managerial")

        cat, q = _pick_non_repeating_fallback(
            target_role="Engineering Manager",
            interview_type="Managerial",
            difficulty="Advanced",
            persona="Hiring Manager",
            existing_questions=[],
            recent_questions=[],
        )
        self.assertTrue(len(q) > 20)
        self.assertIn(cat, {"Managerial", "Behavioral", "HR"})

    def test_separated_decision_and_feedback_schemas(self):
        fb = InterviewAnswerFeedback(
            relevance="Directly addressed caching trade-offs.",
            clarity="Clear and structured.",
            completeness="Missing cache invalidation edge case.",
            role_criteria_notes="Meets intermediate backend expectations on read-heavy systems.",
            strengths=["Identified TTL strategy"],
            areas_for_improvement=["Discuss stale-read handling"],
            actionable_suggestions=["Add a concrete invalidation example"],
            actionable_tip="Mention write-through vs cache-aside invalidation.",
        )
        self.assertIn("backend", fb.role_criteria_notes)

        decision = GeminiNextQuestionDecision(
            should_ask_follow_up=True,
            follow_up_question="You mentioned using Redis TTLs—how did you handle stale reads right after an update?",
            adapted_difficulty="Advanced",
            focus_topic="cache invalidation",
        )
        self.assertTrue(decision.should_ask_follow_up)
        self.assertEqual(decision.adapted_difficulty, "Advanced")

    def test_provider_and_client_are_reused(self):
        from app.ai.client import get_ai_provider
        from app.core.config import Settings

        settings = Settings(
            ai_provider="gemini",
            ai_api_key="test-key-not-used",
            ai_model="gemini-3.8-flash",
        )
        p1 = get_ai_provider(settings)
        p2 = get_ai_provider(settings)
        self.assertIs(p1, p2)
        c1 = p1._get_interactive_client()
        c2 = p1._get_interactive_client()
        self.assertIs(c1, c2)

    def test_stream_start_never_substitutes_hardcoded_fallback_on_timeout(self):
        import json
        from app.ai.providers.gemini_provider import GeminiErrorClassification
        from app.core.auth import AuthenticatedUser
        from app.services import interview_service

        user = AuthenticatedUser(
            id="user-1",
            email="student@example.com",
            full_name="Test Student",
            role="student",
        )
        payload = InterviewSessionCreate(
            target_role="Backend Developer",
            interview_type="Technical",
            difficulty="Intermediate",
            persona="Technical Lead",
            question_count=5,
        )
        mock_provider = MagicMock()
        mock_provider.stream_opening_question.side_effect = TimeoutError("timed out")
        mock_provider.classify_gemini_error.return_value = GeminiErrorClassification(
            code="GEMINI_TIMEOUT",
            message="Gemini timed out. Please click Retry.",
            http_status=504,
            retryable=True,
            retry_after_seconds=None,
        )

        fake_session_row = {
            "id": "11111111-1111-1111-1111-111111111111",
            "profile_id": "prof-1",
            "target_role": "Backend Developer",
            "interview_type": "Technical",
            "difficulty": "Intermediate",
            "persona": "Technical Lead",
            "status": "In Progress",
            "total_questions": 5,
            "answered_questions": 0,
        }

        with patch.object(
            interview_service,
            "_fetch_startup_context",
            return_value=("prof-1", "Skills: Python, FastAPI", [], 12.5),
        ), patch.object(
            interview_service,
            "_ensure_or_create_interview_session",
            return_value=(fake_session_row, True),
        ), patch.object(
            interview_service,
            "_get_existing_opening_answers",
            return_value=[],
        ), patch.object(
            interview_service, "_get_gemini_provider", return_value=mock_provider
        ):
            events = [
                json.loads(line)
                for line in interview_service.stream_interview_session_start(user, payload)
            ]

        types_seen = [e["type"] for e in events]
        self.assertEqual(types_seen, ["status", "error"])
        self.assertEqual(events[1]["code"], "GEMINI_TIMEOUT")
        self.assertEqual(events[1]["session_id"], fake_session_row["id"])
        self.assertNotIn("done", types_seen)

    def test_stream_start_happy_path_emits_status_deltas_and_done(self):
        import json
        from app.core.auth import AuthenticatedUser
        from app.schemas.interviews import InterviewAnswerData, InterviewSessionDetailData
        from app.services import interview_service

        user = AuthenticatedUser(
            id="user-1",
            email="student@example.com",
            full_name="Test Student",
            role="student",
        )
        payload = InterviewSessionCreate(
            target_role="Backend Developer",
            interview_type="Technical",
            difficulty="Intermediate",
            persona="Technical Lead",
            question_count=5,
        )
        mock_provider = MagicMock()
        mock_provider.stream_opening_question.return_value = iter(
            ["Walk me through ", "a FastAPI endpoint you optimized recently?"]
        )
        mock_provider._clean_opening_question_text.side_effect = lambda s: s.strip()

        fake_session_row = {
            "id": "11111111-1111-1111-1111-111111111111",
            "profile_id": "prof-1",
            "target_role": "Backend Developer",
            "interview_type": "Technical",
            "difficulty": "Intermediate",
            "persona": "Technical Lead",
            "status": "In Progress",
            "total_questions": 5,
            "answered_questions": 0,
        }
        fake_detail = InterviewSessionDetailData(
            id=fake_session_row["id"],
            profile_id="prof-1",
            target_role="Backend Developer",
            interview_type="Technical",
            difficulty="Intermediate",
            persona="Technical Lead",
            status="In Progress",
            total_questions=5,
            answered_questions=0,
            answers=[
                InterviewAnswerData(
                    id="ans-1",
                    session_id=fake_session_row["id"],
                    question_order=1,
                    question_text="Walk me through a FastAPI endpoint you optimized recently?",
                    question_category="Technical",
                    is_follow_up=False,
                    feedback_status="pending",
                )
            ],
        )

        with patch.object(
            interview_service,
            "_fetch_startup_context",
            return_value=("prof-1", "Skills: Python, FastAPI", [], 14.2),
        ), patch.object(
            interview_service,
            "_ensure_or_create_interview_session",
            return_value=(fake_session_row, True),
        ), patch.object(
            interview_service,
            "_get_existing_opening_answers",
            return_value=[],
        ), patch.object(
            interview_service, "_get_gemini_provider", return_value=mock_provider
        ), patch.object(
            interview_service,
            "_save_opening_question_for_session",
            return_value=fake_detail,
        ):
            events = [
                json.loads(line)
                for line in interview_service.stream_interview_session_start(user, payload)
            ]

        self.assertEqual([e["type"] for e in events], ["status", "delta", "delta", "done"])
        self.assertEqual(events[0]["session_id"], fake_session_row["id"])
        self.assertEqual(events[-1]["data"]["id"], fake_session_row["id"])
        self.assertIn("context_ms", events[-1]["timings"])

    def test_429_classification_rpm_tpm_and_daily_quota(self):
        from google.genai import errors as genai_errors
        from app.ai.providers.gemini_provider import GeminiAIProvider

        provider = GeminiAIProvider(api_key="test-key", model="gemini-3.8-flash")

        # 1. Temporary RPM 429 with RetryInfo
        rpm_exc = genai_errors.ClientError(
            429,
            {
                "error": {
                    "code": 429,
                    "status": "RESOURCE_EXHAUSTED",
                    "message": "Quota exceeded for GenerateRequestsPerMinutePerProjectPerModel.",
                    "details": [
                        {
                            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                            "violations": [
                                {"quotaId": "GenerateRequestsPerMinutePerProjectPerModel", "quotaValue": "15"}
                            ],
                        },
                        {
                            "@type": "type.googleapis.com/google.rpc.RetryInfo",
                            "retryDelay": "4s",
                        },
                    ],
                }
            },
            None,
        )
        rpm_info = provider.classify_gemini_error(rpm_exc)
        self.assertEqual(rpm_info.code, "GEMINI_RATE_LIMIT_RPM")
        self.assertTrue(rpm_info.retryable)
        self.assertEqual(rpm_info.retry_after_seconds, 4.0)

        # 2. Temporary TPM 429
        tpm_exc = genai_errors.ClientError(
            429,
            {
                "error": {
                    "code": 429,
                    "status": "RESOURCE_EXHAUSTED",
                    "message": "Input tokens per minute limit exceeded.",
                    "details": [
                        {
                            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                            "violations": [
                                {"quotaId": "GenerateContentInputTokensPerModelPerMinute", "quotaValue": "250000"}
                            ],
                        }
                    ],
                }
            },
            None,
        )
        tpm_info = provider.classify_gemini_error(tpm_exc)
        self.assertEqual(tpm_info.code, "GEMINI_RATE_LIMIT_TPM")
        self.assertTrue(tpm_info.retryable)

        # 3. Daily / zero-limit quota exhausted (must NOT be retryable)
        daily_exc = genai_errors.ClientError(
            429,
            {
                "error": {
                    "code": 429,
                    "status": "RESOURCE_EXHAUSTED",
                    "message": "You exceeded your current quota, please check your plan and billing details.",
                    "details": [
                        {
                            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                            "violations": [
                                {"quotaId": "GenerateRequestsPerDayPerProjectPerModel", "quotaValue": "0"}
                            ],
                        }
                    ],
                }
            },
            None,
        )
        daily_info = provider.classify_gemini_error(daily_exc)
        self.assertEqual(daily_info.code, "GEMINI_QUOTA_EXHAUSTED")
        self.assertFalse(daily_info.retryable)

    def test_temporary_429_retries_once_and_daily_quota_does_not_retry(self):
        from google.genai import errors as genai_errors
        from app.ai.providers.gemini_provider import GeminiAIProvider

        provider = GeminiAIProvider(api_key="test-key", model="gemini-3.8-flash")

        # Temporary RPM 429 fails once, succeeds on retry #2
        rpm_exc = genai_errors.ClientError(
            429,
            {
                "error": {
                    "code": 429,
                    "status": "RESOURCE_EXHAUSTED",
                    "message": "RequestsPerMinute exceeded. Please retry in 1s.",
                }
            },
            None,
        )
        fake_chunk = MagicMock()
        fake_chunk.text = "How do you debug a slow FastAPI endpoint?"
        mock_client = MagicMock()
        mock_client.models.generate_content_stream.side_effect = [
            rpm_exc,
            iter([fake_chunk]),
        ]

        with patch.object(provider, "_get_interactive_client", return_value=mock_client), patch(
            "app.ai.providers.gemini_provider.time.sleep"
        ) as mock_sleep:
            out = "".join(
                provider.stream_opening_question(
                    target_role="Backend Developer",
                    interview_type="Technical",
                    difficulty="Intermediate",
                    persona="Technical Lead",
                )
            )
        self.assertIn("FastAPI", out)
        self.assertEqual(mock_client.models.generate_content_stream.call_count, 2)
        self.assertEqual(mock_sleep.call_count, 1)

        # Daily quota exhausted must NOT retry (exact 1 call, 0 sleeps)
        daily_exc = genai_errors.ClientError(
            429,
            {
                "error": {
                    "code": 429,
                    "status": "RESOURCE_EXHAUSTED",
                    "message": "GenerateRequestsPerDay exceeded. Check billing.",
                }
            },
            None,
        )
        mock_client2 = MagicMock()
        mock_client2.models.generate_content_stream.side_effect = daily_exc
        with patch.object(provider, "_get_interactive_client", return_value=mock_client2), patch(
            "app.ai.providers.gemini_provider.time.sleep"
        ) as mock_sleep2:
            with self.assertRaises(genai_errors.ClientError):
                list(
                    provider.stream_opening_question(
                        target_role="Backend Developer",
                        interview_type="Technical",
                        difficulty="Intermediate",
                        persona="Technical Lead",
                    )
                )
        self.assertEqual(mock_client2.models.generate_content_stream.call_count, 1)
        self.assertEqual(mock_sleep2.call_count, 0)

    def test_retry_reuses_preserved_session_and_skips_gemini_if_q1_exists(self):
        import json
        from uuid import UUID
        from app.core.auth import AuthenticatedUser
        from app.schemas.interviews import InterviewAnswerData
        from app.services import interview_service

        sid = "22222222-2222-2222-2222-222222222222"
        user = AuthenticatedUser(
            id="user-1",
            email="student@example.com",
            full_name="Test Student",
            role="student",
        )
        payload = InterviewSessionCreate(
            session_id=UUID(sid),
            target_role="Backend Developer",
            interview_type="Technical",
            difficulty="Intermediate",
            persona="Technical Lead",
            question_count=5,
        )
        existing_row = {
            "id": sid,
            "profile_id": "prof-1",
            "target_role": "Backend Developer",
            "interview_type": "Technical",
            "difficulty": "Intermediate",
            "persona": "Technical Lead",
            "status": "In Progress",
            "total_questions": 5,
            "answered_questions": 0,
        }
        existing_q1 = [
            InterviewAnswerData(
                id="ans-1",
                session_id=sid,
                question_order=1,
                question_text="Walk me through a challenging API bug you resolved?",
                question_category="Technical",
                is_follow_up=False,
                feedback_status="pending",
            )
        ]
        mock_provider = MagicMock()

        with patch.object(
            interview_service,
            "_fetch_startup_context",
            return_value=("prof-1", "Skills: Python", [], 8.0),
        ), patch.object(
            interview_service,
            "_get_owned_session_row",
            return_value=existing_row,
        ) as mock_owned, patch.object(
            interview_service,
            "_insert_session_row_safe",
        ) as mock_insert, patch.object(
            interview_service,
            "_get_existing_opening_answers",
            return_value=existing_q1,
        ), patch.object(
            interview_service, "_get_gemini_provider", return_value=mock_provider
        ):
            events = [
                json.loads(line)
                for line in interview_service.stream_interview_session_start(user, payload)
            ]

        mock_owned.assert_called_once_with(user, sid)
        mock_insert.assert_not_called()
        mock_provider.stream_opening_question.assert_not_called()
        self.assertEqual([e["type"] for e in events], ["done"])
        self.assertEqual(events[0]["data"]["id"], sid)

    def test_concurrent_duplicate_opening_request_is_blocked(self):
        import json
        from uuid import UUID
        from app.core.auth import AuthenticatedUser
        from app.services import interview_service

        sid = "33333333-3333-3333-3333-333333333333"
        user = AuthenticatedUser(
            id="user-1",
            email="student@example.com",
            full_name="Test Student",
            role="student",
        )
        payload = InterviewSessionCreate(
            session_id=UUID(sid),
            target_role="Backend Developer",
            interview_type="Technical",
            difficulty="Intermediate",
            persona="Technical Lead",
            question_count=5,
        )
        existing_row = {
            "id": sid,
            "profile_id": "prof-1",
            "target_role": "Backend Developer",
            "interview_type": "Technical",
            "difficulty": "Intermediate",
            "persona": "Technical Lead",
            "status": "In Progress",
            "total_questions": 5,
            "answered_questions": 0,
        }
        self.assertTrue(interview_service._acquire_opening_slot(sid))
        try:
            with patch.object(
                interview_service,
                "_fetch_startup_context",
                return_value=("prof-1", "Skills: Python", [], 8.0),
            ), patch.object(
                interview_service,
                "_get_owned_session_row",
                return_value=existing_row,
            ), patch.object(
                interview_service,
                "_get_existing_opening_answers",
                return_value=[],
            ):
                events = [
                    json.loads(line)
                    for line in interview_service.stream_interview_session_start(user, payload)
                ]
            self.assertEqual(events[0]["type"], "error")
            self.assertEqual(events[0]["code"], "OPENING_IN_PROGRESS")
        finally:
            interview_service._release_opening_slot(sid)


if __name__ == "__main__":
    unittest.main()
