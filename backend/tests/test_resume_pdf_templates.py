"""Tests verifying A4 PDF layout, ATS text readability, and multi-page rendering for all 3 resume templates."""

import unicodedata
import unittest

import pymupdf

from app.schemas.resume import (
    CertificationEntry,
    EducationEntry,
    ExperienceEntry,
    PersonalDetails,
    ProjectEntry,
    ResumeContent,
)
from app.services.resume_parser import render_resume_pdf


def _inspect_pdf(pdf_bytes: bytes):
    doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        pages = []
        for page in doc:
            pages.append(
                {
                    "width": round(page.rect.width, 1),
                    "height": round(page.rect.height, 1),
                    "text": unicodedata.normalize("NFKC", page.get_text("text")).strip(),
                }
            )
        return pages
    finally:
        doc.close()


class TestResumePdfTemplates(unittest.TestCase):
    def test_minimal_student_resume_across_all_three_templates(self):
        minimal = ResumeContent(
            personal=PersonalDetails(
                full_name="Aarav Sharma",
                email="aarav@example.edu",
                location="Bengaluru, India",
            ),
            education=[
                EducationEntry(
                    institution="National Institute of Technology",
                    degree="B.Tech",
                    field_of_study="Computer Science",
                    graduation_year="2026",
                )
            ],
            skills=["Python", "SQL", "Git"],
        )

        for tpl in ("classic", "modern", "graduate", "compact"):
            pdf_bytes = render_resume_pdf("Aarav Resume", tpl, minimal)
            self.assertTrue(pdf_bytes.startswith(b"%PDF-"))
            pages = _inspect_pdf(pdf_bytes)
            self.assertEqual(len(pages), 1)
            # True A4 dimensions (~595 x 842 pt)
            self.assertAlmostEqual(pages[0]["width"], 595.0, delta=1.5)
            self.assertAlmostEqual(pages[0]["height"], 842.0, delta=1.5)
            text = pages[0]["text"]
            self.assertIn("Aarav Sharma", text)
            self.assertIn("National Institute of Technology", text)
            self.assertIn("Python, SQL, Git", text)
            # Missing sections must NOT appear
            self.assertNotIn("CERTIFICATIONS", text.upper())
            self.assertNotIn("EXPERIENCE", text.upper())

    def test_rich_graduate_resume_with_grouped_skills_projects_and_certifications(self):
        rich = ResumeContent(
            personal=PersonalDetails(
                full_name="Diya Nair",
                headline="Final-Year CS Student | Full Stack & Backend Developer",
                email="diya.nair@example.edu",
                phone="+91 98765 43210",
                location="Mumbai, India",
                linkedin="linkedin.com/in/diyanair",
                github="github.com/diyanair",
            ),
            summary="Computer Science undergraduate focused on reliable REST APIs and clean React interfaces.",
            education=[
                EducationEntry(
                    institution="Mumbai University",
                    degree="B.E.",
                    field_of_study="Computer Engineering",
                    graduation_year="2026",
                    gpa="9.1 / 10",
                )
            ],
            skills=[
                "Python",
                "JavaScript",
                "SQL",
                "React",
                "FastAPI",
                "PostgreSQL",
                "Docker",
                "Git",
            ],
            projects=[
                ProjectEntry(
                    name="Smart Campus Placement Portal",
                    tech_stack="React, FastAPI, PostgreSQL",
                    link="github.com/diyanair/placement-portal",
                    description="- Built role-based student and recruiter dashboards.\n- Reduced query latency by indexing application status filters.",
                ),
                ProjectEntry(
                    name="API Rate Limiter Service",
                    tech_stack="Python, Redis, Docker",
                    description="Implemented token-bucket middleware supporting configurable per-route limits.",
                ),
            ],
            experience=[
                ExperienceEntry(
                    role="Backend Engineering Intern",
                    organization="FinStack Labs",
                    duration="May 2025 – Jul 2025",
                    description="- Developed webhook verification endpoints in FastAPI.\n- Added automated unit tests covering edge cases.",
                )
            ],
            certifications=[
                CertificationEntry(
                    name="AWS Certified Cloud Practitioner",
                    issuer="Amazon Web Services",
                    year="2025",
                ),
                CertificationEntry(
                    name="Meta Front-End Developer Certificate",
                    issuer="Coursera",
                    year="2024",
                ),
            ],
        )

        for tpl in ("classic", "modern", "graduate"):
            pdf_bytes = render_resume_pdf("Diya Resume", tpl, rich)
            pages = _inspect_pdf(pdf_bytes)
            self.assertGreaterEqual(len(pages), 1)
            full_text = "\n".join(p["text"] for p in pages)
            self.assertIn("Diya Nair", full_text)
            self.assertIn("Languages:", full_text)
            self.assertIn("Frameworks & Libraries:", full_text)
            self.assertIn("Smart Campus Placement Portal", full_text)
            self.assertIn("AWS Certified Cloud Practitioner", full_text)
            # Graduate template places Education before Projects & Experience
            if tpl == "graduate":
                self.assertLess(
                    full_text.upper().find("EDUCATION"),
                    full_text.upper().find("PROJECTS"),
                )

    def test_multipage_resume_flows_cleanly_without_blank_pages(self):
        many_projects = [
            ProjectEntry(
                name=f"Distributed Systems Project #{i}",
                tech_stack="Python, FastAPI, PostgreSQL, Docker",
                link=f"github.com/student/project-{i}",
                description=(
                    f"- Designed modular microservice architecture for module {i} handling concurrent requests.\n"
                    f"- Built automated integration tests and CI pipelines verifying data consistency.\n"
                    f"- Documented REST API contracts and benchmarked p95 latency under load."
                ),
            )
            for i in range(1, 13)
        ]
        long_resume = ResumeContent(
            personal=PersonalDetails(
                full_name="Rohan Kulkarni",
                headline="Software Engineering Graduate",
                email="rohan@example.edu",
            ),
            summary="Detailed graduate portfolio spanning backend engineering, data pipelines, and cloud infrastructure.",
            education=[
                EducationEntry(
                    institution="Pune Institute of Computer Technology",
                    degree="B.E.",
                    field_of_study="Information Technology",
                    graduation_year="2026",
                )
            ],
            skills=["Python", "Java", "React", "FastAPI", "PostgreSQL", "Docker", "AWS"],
            projects=many_projects,
        )

        for tpl in ("classic", "modern", "graduate"):
            pdf_bytes = render_resume_pdf("Rohan Multi-Page", tpl, long_resume)
            pages = _inspect_pdf(pdf_bytes)
            self.assertGreaterEqual(len(pages), 2)
            # Every page must have real non-empty text (no blank trailing page) and A4 size
            for page in pages:
                self.assertAlmostEqual(page["width"], 595.0, delta=1.5)
                self.assertAlmostEqual(page["height"], 842.0, delta=1.5)
                self.assertGreater(len(page["text"]), 40)


if __name__ == "__main__":
    unittest.main()
