"""Focused tests for strict PDF upload validation on resume analysis endpoints."""

import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.api.routes import resumes as resumes_route
from app.core.auth import AuthenticatedUser, require_student
from app.main import app
from app.schemas.resume import (
    ExtractedResumeData,
    GeminiAnalysisBlock,
    ResumeAnalysisJobData,
    ResumeAnalysisResult,
)
from app.services.resume_parser import MAX_PDF_BYTES


def _fake_student() -> AuthenticatedUser:
    return AuthenticatedUser(
        id="user-student-1",
        email="student@example.com",
        full_name="Test Student",
        role="student",
    )


def _fake_analysis_result() -> ResumeAnalysisResult:
    return ResumeAnalysisResult(
        file_name="Resume.PDF",
        storage_path="user-student-1/resume.pdf",
        storage_saved=True,
        extracted_data=ExtractedResumeData(),
        gemini_analysis=GeminiAnalysisBlock(status="unconfigured"),
    )


def _fake_job_data() -> ResumeAnalysisJobData:
    return ResumeAnalysisJobData(
        job_id="11111111-1111-1111-1111-111111111111",
        status="queued",
        file_name="Resume.PDF",
        deduplicated=False,
        created_at="2026-12-17T00:00:00+00:00",
        result=_fake_analysis_result(),
    )


class TestResumePdfUploadValidation(unittest.TestCase):
    def setUp(self):
        app.dependency_overrides[require_student] = _fake_student
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.pop(require_student, None)

    def test_valid_pdf_passes_sync_and_async_routes_case_insensitive(self):
        valid_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"
        with patch.object(
            resumes_route, "analyze_uploaded_pdf", return_value=_fake_analysis_result()
        ) as mock_sync:
            resp = self.client.post(
                "/api/resumes/analyze",
                files={"file": ("My_Resume.PDF", valid_bytes, "application/pdf")},
            )
        self.assertEqual(resp.status_code, 200)
        mock_sync.assert_called_once()

        with patch.object(
            resumes_route, "create_analysis_job", return_value=_fake_job_data()
        ) as mock_async:
            resp2 = self.client.post(
                "/api/resumes/analyze-async",
                files={"file": ("My_Resume.PDF", valid_bytes, "application/pdf")},
            )
        self.assertEqual(resp2.status_code, 202)
        mock_async.assert_called_once()

    def test_non_pdf_extension_rejected_before_processing(self):
        with patch.object(resumes_route, "analyze_uploaded_pdf") as mock_sync, patch.object(
            resumes_route, "create_analysis_job"
        ) as mock_async:
            r1 = self.client.post(
                "/api/resumes/analyze",
                files={"file": ("resume.docx", b"%PDF-1.4 fake", "application/octet-stream")},
            )
            r2 = self.client.post(
                "/api/resumes/analyze-async",
                files={"file": ("resume.txt", b"%PDF-1.4 fake", "")},
            )
        self.assertEqual(r1.status_code, 400)
        self.assertEqual(r2.status_code, 400)
        self.assertIn(".pdf", r1.text.lower())
        mock_sync.assert_not_called()
        mock_async.assert_not_called()

    def test_incorrect_pdf_magic_signature_rejected_before_processing(self):
        with patch.object(resumes_route, "analyze_uploaded_pdf") as mock_sync, patch.object(
            resumes_route, "create_analysis_job"
        ) as mock_async:
            r1 = self.client.post(
                "/api/resumes/analyze",
                files={"file": ("fake.pdf", b"NOT_A_PDF_HEADER_12345", "application/pdf")},
            )
            r2 = self.client.post(
                "/api/resumes/analyze-async",
                files={"file": ("fake.pdf", b"<html>not a pdf</html>", "application/pdf")},
            )
        self.assertEqual(r1.status_code, 400)
        self.assertEqual(r2.status_code, 400)
        self.assertIn("%pdf-", r1.text.lower())
        mock_sync.assert_not_called()
        mock_async.assert_not_called()

    def test_empty_file_rejected_before_processing(self):
        with patch.object(resumes_route, "analyze_uploaded_pdf") as mock_sync, patch.object(
            resumes_route, "create_analysis_job"
        ) as mock_async:
            r1 = self.client.post(
                "/api/resumes/analyze",
                files={"file": ("empty.pdf", b"", "application/pdf")},
            )
            r2 = self.client.post(
                "/api/resumes/analyze-async",
                files={"file": ("empty.pdf", b"", "application/pdf")},
            )
        self.assertEqual(r1.status_code, 400)
        self.assertEqual(r2.status_code, 400)
        self.assertIn("empty", r1.text.lower())
        mock_sync.assert_not_called()
        mock_async.assert_not_called()

    def test_oversized_file_exceeding_5mb_rejected_before_processing(self):
        oversized = b"%PDF-1.4\n" + (b"A" * MAX_PDF_BYTES)
        with patch.object(resumes_route, "analyze_uploaded_pdf") as mock_sync, patch.object(
            resumes_route, "create_analysis_job"
        ) as mock_async:
            r1 = self.client.post(
                "/api/resumes/analyze",
                files={"file": ("huge.pdf", oversized, "application/pdf")},
            )
            r2 = self.client.post(
                "/api/resumes/analyze-async",
                files={"file": ("huge.pdf", oversized, "application/pdf")},
            )
        self.assertEqual(r1.status_code, 400)
        self.assertEqual(r2.status_code, 400)
        self.assertIn("5 mb", r1.text.lower())
        mock_sync.assert_not_called()
        mock_async.assert_not_called()


if __name__ == "__main__":
    unittest.main()
