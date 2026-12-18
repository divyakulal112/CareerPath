"""Unit tests for optimized resume text preparation, Gemini client/retry handling, and async job lifecycle."""

import time
import unittest
from unittest.mock import MagicMock, patch

from google.genai import errors as genai_errors
import pymupdf

from app.ai.providers.gemini_provider import (
    GeminiAIProvider,
    MAX_RESUME_CHARS_FOR_LLM,
    RESUME_MAX_OUTPUT_TOKENS,
    get_cached_gemini_provider,
)
from app.core.auth import AuthenticatedUser
from app.core.config import Settings
from app.schemas.resume import GeminiAnalysisBlock, GeminiResumeCritique
from app.services import resume_jobs
from app.services.resume_parser import extract_text_from_pdf, prepare_resume_text_for_llm


def _make_sample_pdf(text: str = "Aarav Mehta\nPython FastAPI React\nBuilt CareerMind") -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    raw = doc.tobytes()
    doc.close()
    return raw


class TestResumeAnalysisOptimization(unittest.TestCase):
    def test_prepare_resume_text_compacts_whitespace_and_footers(self):
        messy = (
            "  Aarav   Mehta  \r\n\r\n\r\n\r\n"
            "Skills:\tPython,   FastAPI\n"
            "Page 1 of 2\n\n\n"
            "Projects:\n"
            "Built   REST APIs  \n"
            "2 / 2\n"
        )
        cleaned = prepare_resume_text_for_llm(messy, max_chars=500)
        self.assertNotIn("Page 1 of 2", cleaned)
        self.assertNotIn("2 / 2", cleaned)
        self.assertNotIn("\n\n\n", cleaned)
        self.assertIn("Aarav Mehta", cleaned)
        self.assertIn("Skills: Python, FastAPI", cleaned)

        long_text = "\n".join(f"Line {i}: Python FastAPI backend engineering project" for i in range(400))
        truncated = prepare_resume_text_for_llm(long_text, max_chars=500)
        self.assertLessEqual(len(truncated), 500)
        self.assertTrue(len(truncated) > 400)

    def test_extract_text_from_pdf_handles_real_pdf(self):
        raw = _make_sample_pdf("Jane Doe\nSoftware Engineer\nPython SQL")
        text, pages = extract_text_from_pdf(raw)
        self.assertEqual(pages, 1)
        self.assertIn("Jane Doe", text)

    def test_cached_provider_reuses_instance(self):
        p1 = get_cached_gemini_provider("test-key-1", "gemini-3.8-flash")
        p2 = get_cached_gemini_provider("test-key-1", "gemini-3.8-flash")
        p3 = get_cached_gemini_provider("test-key-2", "gemini-3.8-flash")
        self.assertIs(p1, p2)
        self.assertIsNot(p1, p3)

    def test_analyze_resume_config_sets_thinking_budget_zero_and_caps_tokens(self):
        provider = GeminiAIProvider(api_key="fake-key", model="gemini-3.8-flash")
        config = provider._build_resume_config()
        self.assertLessEqual(config.max_output_tokens, RESUME_MAX_OUTPUT_TOKENS)
        if getattr(config, "thinking_config", None) is not None:
            self.assertEqual(config.thinking_config.thinking_budget, 0)

    def test_analyze_resume_fails_fast_on_daily_quota_exhausted(self):
        provider = GeminiAIProvider(api_key="fake-key", model="gemini-3.8-flash")
        fake_client = MagicMock()

        daily_exc = genai_errors.APIError(
            429,
            {
                "error": {
                    "code": 429,
                    "status": "RESOURCE_EXHAUSTED",
                    "message": "Quota exceeded for RequestsPerDay",
                    "details": [
                        {
                            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                            "violations": [
                                {"quotaId": "GenerateRequestsPerDayPerProject", "quotaValue": "0"}
                            ],
                        }
                    ],
                }
            },
        )
        fake_client.models.generate_content.side_effect = daily_exc

        with patch.object(provider, "_get_resume_client", return_value=fake_client):
            result = provider.analyze_resume("Python developer resume text", "Backend Developer")

        self.assertEqual(result.status, "failed")
        self.assertIn("quota", (result.error_message or "").lower())
        # Must NOT retry daily quota exhaustion
        self.assertEqual(fake_client.models.generate_content.call_count, 1)

    def test_analyze_resume_retries_once_on_timeout_then_succeeds(self):
        provider = GeminiAIProvider(api_key="fake-key", model="gemini-3.8-flash")
        fake_client = MagicMock()
        fake_resp = MagicMock()
        fake_resp.parsed = GeminiResumeCritique(overall_summary="Clear technical resume.")

        fake_client.models.generate_content.side_effect = [
            TimeoutError("read timed out"),
            fake_resp,
        ]

        with patch.object(provider, "_get_resume_client", return_value=fake_client), patch(
            "app.ai.providers.gemini_provider.time.sleep", return_value=None
        ):
            result = provider.analyze_resume("Python developer resume text", "Backend Developer")

        self.assertEqual(result.status, "succeeded")
        self.assertEqual(fake_client.models.generate_content.call_count, 2)
        self.assertEqual(result.critique.overall_summary, "Clear technical resume.")

    def test_async_job_completes_and_does_not_block_on_storage_upload(self):
        student = AuthenticatedUser(
            id="user-opt-test",
            email="opt@example.com",
            full_name="Opt Tester",
            role="student",
        )
        settings = Settings(
            ai_provider="gemini",
            ai_api_key="fake-key",
            ai_model="gemini-3.8-flash",
        )
        pdf_bytes = _make_sample_pdf("Opt Tester\nPython React FastAPI")

        fake_provider = MagicMock()
        fake_provider.analyze_resume.return_value = GeminiAnalysisBlock(
            status="succeeded",
            provider="gemini",
            model="gemini-3.8-flash",
            duration_ms=120,
            critique=GeminiResumeCritique(overall_summary="Strong backend focus."),
        )

        with patch.object(
            resume_jobs, "get_cached_gemini_provider", return_value=fake_provider
        ), patch.object(
            resume_jobs,
            "_upload_pdf_to_private_storage",
            return_value=("user-opt-test/sample.pdf", True),
        ):
            job = resume_jobs.create_analysis_job(
                current_user=student,
                file_name="resume.pdf",
                file_bytes=pdf_bytes,
                target_role="Backend Developer",
                settings=settings,
            )
            self.assertIn(job.status, {"queued", "processing", "completed"})

            # Wait briefly for background worker to finish
            deadline = time.perf_counter() + 5.0
            final_job = job
            while time.perf_counter() < deadline:
                final_job = resume_jobs.get_analysis_job(student, job.job_id)
                if final_job.status in {"completed", "failed"}:
                    break
                time.sleep(0.05)

        self.assertEqual(final_job.status, "completed")
        self.assertEqual(final_job.result.gemini_analysis.status, "succeeded")
        self.assertTrue(final_job.result.storage_saved)
        self.assertEqual(final_job.result.storage_path, "user-opt-test/sample.pdf")

    def test_dotenv_duplicate_keys_use_last_entry_and_respect_timeout_ms(self):
        import os
        import tempfile
        from pathlib import Path
        from app.core.config import load_dotenv_file

        with tempfile.TemporaryDirectory() as tmpdir:
            env_file = Path(tmpdir) / ".env"
            env_file.write_text(
                "TEST_CM_DUP_KEY=first\nTEST_CM_DUP_KEY=second\n",
                encoding="utf-8",
            )
            os.environ.pop("TEST_CM_DUP_KEY", None)
            try:
                load_dotenv_file(env_file)
                self.assertEqual(os.environ.get("TEST_CM_DUP_KEY"), "second")
            finally:
                os.environ.pop("TEST_CM_DUP_KEY", None)

        p45 = get_cached_gemini_provider("test-key-timeout", "gemini-4-hydrogen", timeout_ms=45000)
        p90 = get_cached_gemini_provider("test-key-timeout", "gemini-4-hydrogen", timeout_ms=90000)
        self.assertEqual(p45.timeout_ms, 45000)
        self.assertEqual(p90.timeout_ms, 90000)
        self.assertIsNot(p45, p90)

    def test_polling_endpoint_returns_202_while_processing_and_200_failed_on_gemini_error(self):
        import threading
        from fastapi.testclient import TestClient
        from app.core.auth import require_student
        from app.main import app

        student = AuthenticatedUser(
            id="user-poll-test",
            email="poll@example.com",
            full_name="Poll Tester",
            role="student",
        )
        settings = Settings(
            ai_provider="gemini",
            ai_api_key="fake-key",
            ai_model="gemini-4-hydrogen",
        )
        pdf_bytes = _make_sample_pdf("Poll Tester\nPython FastAPI\nBuilt CareerMind")

        gate = threading.Event()
        fake_provider = MagicMock()

        def _slow_fail(*_args, **_kwargs):
            gate.wait(timeout=5.0)
            return GeminiAnalysisBlock(
                status="failed",
                provider="gemini",
                model="gemini-4-hydrogen",
                duration_ms=450,
                error_message="Google Gemini (gemini-4-hydrogen) timed out before finishing the review.",
            )

        fake_provider.analyze_resume.side_effect = _slow_fail

        app.dependency_overrides[require_student] = lambda: student
        client = TestClient(app)
        try:
            with patch.object(
                resume_jobs, "get_settings", return_value=settings
            ), patch.object(
                resume_jobs, "get_cached_gemini_provider", return_value=fake_provider
            ), patch.object(
                resume_jobs,
                "_upload_pdf_to_private_storage",
                return_value=("user-poll-test/resume.pdf", True),
            ):
                post_resp = client.post(
                    "/api/resumes/analyze-async",
                    files={"file": ("resume.pdf", pdf_bytes, "application/pdf")},
                    data={"target_role": "Backend Developer"},
                )
                self.assertEqual(post_resp.status_code, 202)
                job_id = post_resp.json()["data"]["job_id"]

                # While background Gemini call is in-flight, GET must return 202 + no-store
                poll_in_flight = client.get(f"/api/resumes/analyze/jobs/{job_id}")
                self.assertEqual(poll_in_flight.status_code, 202)
                self.assertEqual(poll_in_flight.headers.get("cache-control"), "no-store")
                self.assertIn(poll_in_flight.json()["data"]["status"], {"queued", "processing"})

                # Release background worker to finish with a Gemini failure
                gate.set()
                deadline = time.perf_counter() + 5.0
                final_resp = poll_in_flight
                while time.perf_counter() < deadline:
                    final_resp = client.get(f"/api/resumes/analyze/jobs/{job_id}")
                    if final_resp.status_code == 200:
                        break
                    time.sleep(0.05)

                self.assertEqual(final_resp.status_code, 200)
                body = final_resp.json()["data"]
                self.assertEqual(body["status"], "failed")
                self.assertIn("timed out", body["error_message"].lower())
                self.assertEqual(body["result"]["gemini_analysis"]["status"], "failed")
                # PyMuPDF deterministic extraction must remain intact
                self.assertEqual(body["result"]["extracted_data"]["page_count"], 1)
                self.assertIn("Python", body["result"]["extracted_data"]["skills"])
        finally:
            gate.set()
            app.dependency_overrides.pop(require_student, None)


if __name__ == "__main__":
    unittest.main()
