"""PyMuPDF text extraction, structured resume parsing, career matching, and PDF export."""

from html import escape
import io
import re
from typing import Dict, List, Tuple

import pymupdf

from app.schemas.resume import (
    CareerMatchResult,
    ExtractedContact,
    ExtractedResumeData,
    ResumeContent,
)

MAX_PDF_BYTES = 5 * 1024 * 1024  # 5 MB

KNOWN_SKILLS: List[str] = [
    "Python",
    "JavaScript",
    "TypeScript",
    "Java",
    "C++",
    "C#",
    "Go",
    "Rust",
    "SQL",
    "PostgreSQL",
    "MySQL",
    "MongoDB",
    "Supabase",
    "Firebase",
    "React",
    "Next.js",
    "Vue",
    "Angular",
    "HTML",
    "CSS",
    "Tailwind CSS",
    "Node.js",
    "Express",
    "FastAPI",
    "Django",
    "Flask",
    "REST API",
    "GraphQL",
    "Docker",
    "Kubernetes",
    "Git",
    "GitHub",
    "Linux",
    "AWS",
    "Azure",
    "GCP",
    "CI/CD",
    "Machine Learning",
    "Deep Learning",
    "PyTorch",
    "TensorFlow",
    "scikit-learn",
    "Pandas",
    "NumPy",
    "Power BI",
    "Tableau",
    "Excel",
    "Data Analysis",
    "Statistics",
    "Figma",
    "UI/UX",
    "Wireframing",
    "Prototyping",
    "Testing",
    "Jest",
    "Pytest",
    "Agile",
    "Communication",
    "Leadership",
    "Problem Solving",
]

ROLE_SKILL_RUBRICS: Dict[str, List[str]] = {
    "Frontend Developer": [
        "HTML",
        "CSS",
        "JavaScript",
        "TypeScript",
        "React",
        "Git",
        "REST API",
        "Testing",
    ],
    "Backend Developer": [
        "Python",
        "FastAPI",
        "SQL",
        "PostgreSQL",
        "REST API",
        "Git",
        "Docker",
        "Testing",
    ],
    "Full Stack Developer": [
        "HTML",
        "CSS",
        "JavaScript",
        "React",
        "Python",
        "Node.js",
        "SQL",
        "REST API",
        "Git",
        "Docker",
    ],
    "Python Developer": [
        "Python",
        "FastAPI",
        "Django",
        "SQL",
        "PostgreSQL",
        "REST API",
        "Git",
        "Pytest",
    ],
    "Data Analyst": [
        "Python",
        "SQL",
        "Excel",
        "Pandas",
        "Data Analysis",
        "Statistics",
        "Power BI",
        "Tableau",
    ],
    "Machine Learning Engineer": [
        "Python",
        "Machine Learning",
        "Deep Learning",
        "PyTorch",
        "scikit-learn",
        "Pandas",
        "NumPy",
        "SQL",
        "Docker",
        "Git",
    ],
    "DevOps Engineer": [
        "Linux",
        "Docker",
        "Kubernetes",
        "CI/CD",
        "AWS",
        "Git",
        "Python",
    ],
    "UI/UX Designer": [
        "Figma",
        "UI/UX",
        "Wireframing",
        "Prototyping",
        "HTML",
        "CSS",
        "Communication",
    ],
}

SECTION_HEADING_PATTERNS: List[Tuple[str, re.Pattern[str]]] = [
    ("education", re.compile(r"^(education|academic\s+background|qualifications)\b", re.I)),
    ("skills", re.compile(r"^(skills|technical\s+skills|core\s+competencies|technologies)\b", re.I)),
    ("projects", re.compile(r"^(projects|academic\s+projects|personal\s+projects|key\s+projects)\b", re.I)),
    ("experience", re.compile(r"^(experience|work\s+experience|internships?|employment|professional\s+experience)\b", re.I)),
    ("certifications", re.compile(r"^(certifications?|licenses?|courses|awards)\b", re.I)),
    ("summary", re.compile(r"^(summary|profile|objective|about\s+me)\b", re.I)),
]


def extract_text_from_pdf(file_bytes: bytes) -> Tuple[str, int]:
    """Extract readable text and page count from a PDF using PyMuPDF."""
    if not file_bytes or not file_bytes.startswith(b"%PDF-"):
        raise ValueError("Uploaded file is not a valid PDF document.")

    if len(file_bytes) > MAX_PDF_BYTES:
        raise ValueError("PDF file exceeds the 5 MB size limit.")

    try:
        doc = pymupdf.open(stream=file_bytes, filetype="pdf")
    except Exception as exc:
        raise ValueError("Unable to open PDF file. Ensure it is not corrupted or encrypted.") from exc

    try:
        if doc.is_encrypted:
            raise ValueError("Encrypted or password-protected PDFs cannot be analyzed.")

        page_count = doc.page_count
        pages_text = [page.get_text("text") for page in doc]
        full_text = "\n".join(pages_text).strip()
        return full_text, page_count
    finally:
        doc.close()


def _extract_contact(raw_text: str) -> ExtractedContact:
    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", raw_text)
    phone_match = re.search(
        r"(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)?\d{3}[\s.-]?\d{4}", raw_text
    )
    linkedin_match = re.search(
        r"(?:https?://)?(?:www\.)?linkedin\.com/in/[A-Za-z0-9_-]+/?", raw_text, re.I
    )
    github_match = re.search(
        r"(?:https?://)?(?:www\.)?github\.com/[A-Za-z0-9_-]+/?", raw_text, re.I
    )

    lines = [line.strip() for line in raw_text.splitlines() if line.strip()]
    candidate_name = None
    for line in lines[:4]:
        if (
            "@" not in line
            and "http" not in line.lower()
            and not re.search(r"\d{4}", line)
            and 2 <= len(line.split()) <= 5
            and len(line) <= 55
        ):
            candidate_name = line
            break

    return ExtractedContact(
        name=candidate_name,
        email=email_match.group(0) if email_match else None,
        phone=phone_match.group(0).strip() if phone_match else None,
        linkedin=linkedin_match.group(0) if linkedin_match else None,
        github=github_match.group(0) if github_match else None,
    )


def _split_sections(raw_text: str) -> Dict[str, List[str]]:
    sections: Dict[str, List[str]] = {
        "education": [],
        "skills": [],
        "projects": [],
        "experience": [],
        "certifications": [],
        "summary": [],
    }
    current_section = None

    for raw_line in raw_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        cleaned_heading = re.sub(r"[:\-|•]+$", "", line).strip()
        matched_heading = None
        if len(cleaned_heading) <= 45:
            for section_name, pattern in SECTION_HEADING_PATTERNS:
                if pattern.match(cleaned_heading):
                    matched_heading = section_name
                    break

        if matched_heading:
            current_section = matched_heading
            remainder = re.sub(r"^[^:]+:", "", line).strip() if ":" in line else ""
            if remainder:
                sections[current_section].append(remainder)
            continue

        if current_section:
            sections[current_section].append(line)

    return sections


def _extract_skills(raw_text: str, skill_lines: List[str]) -> List[str]:
    found: List[str] = []
    seen = set()

    def _add(skill: str) -> None:
        cleaned = skill.strip("•-* \t")
        if cleaned and 1 < len(cleaned) <= 45 and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            found.append(cleaned)

    # 1. Explicit tokens from Skills section
    for line in skill_lines:
        if ":" in line:
            line = line.split(":", 1)[1]
        for token in re.split(r"[,|•/]+", line):
            token_clean = token.strip()
            if token_clean and len(token_clean.split()) <= 4:
                _add(token_clean)

    # 2. Dictionary scan across entire resume text for known technical/career skills
    for known in KNOWN_SKILLS:
        pattern = re.compile(r"(?<!\w)" + re.escape(known) + r"(?!\w)", re.I)
        if pattern.search(raw_text):
            _add(known)

    return found


def parse_resume_text(raw_text: str, page_count: int) -> ExtractedResumeData:
    """Parse extracted PDF text into structured resume sections."""
    contact = _extract_contact(raw_text)
    sections = _split_sections(raw_text)
    skills = _extract_skills(raw_text, sections["skills"])
    words = re.findall(r"\b\w+\b", raw_text)

    return ExtractedResumeData(
        contact=contact,
        education=sections["education"][:12],
        skills=skills[:40],
        projects=sections["projects"][:15],
        experience=sections["experience"][:15],
        certifications=sections["certifications"][:10],
        word_count=len(words),
        page_count=page_count,
        raw_text_preview=raw_text[:800],
    )


def evaluate_resume_quality(
    extracted: ExtractedResumeData, raw_text: str
) -> Tuple[List[str], List[str], List[str]]:
    """Deterministically detect missing sections, unclear content, and actionable suggestions."""
    missing_sections: List[str] = []
    unclear_items: List[str] = []
    suggestions: List[str] = []

    if not extracted.contact.email:
        missing_sections.append("Contact Email")
        suggestions.append("Add a professional email address in the resume header.")
    if not extracted.contact.phone:
        missing_sections.append("Phone Number")
    if not extracted.education:
        missing_sections.append("Education")
        suggestions.append(
            "Include an Education section with your degree, institution, and graduation year."
        )
    if not extracted.skills:
        missing_sections.append("Skills")
        suggestions.append(
            "Add a dedicated Skills section grouping languages, frameworks, and tools."
        )
    if not extracted.projects:
        missing_sections.append("Projects")
        suggestions.append(
            "List 2–3 concrete projects with the technologies used and outcomes achieved."
        )
    if not extracted.experience:
        missing_sections.append("Experience / Internships")
        suggestions.append(
            "Include internships, part-time roles, or campus leadership under an Experience heading."
        )
    if not extracted.certifications:
        missing_sections.append("Certifications")

    if extracted.word_count < 120:
        unclear_items.append(
            f"Resume text is very brief ({extracted.word_count} words), which may omit key details or indicate an image-heavy PDF."
        )
        suggestions.append(
            "Ensure your PDF uses selectable text (not scanned images) and expand project/experience bullets."
        )

    if extracted.page_count > 2:
        unclear_items.append(
            f"Resume spans {extracted.page_count} pages; student and early-career resumes are usually clearest on 1 page."
        )
        suggestions.append("Trim older or repetitive bullets to keep the resume concise (1–2 pages).")

    has_metrics = bool(re.search(r"\b\d+\s*(%|x|\+|users|projects|hours|ms|s|k|m)\b", raw_text, re.I))
    if not has_metrics and (extracted.projects or extracted.experience):
        unclear_items.append(
            "No quantifiable outcomes or metrics (such as percentages, counts, or speedups) were detected."
        )
        suggestions.append(
            "Add measurable results to your experience and project bullets (e.g., 'Reduced load time by 30%')."
        )

    if not extracted.contact.github and not extracted.contact.linkedin:
        unclear_items.append("Neither a GitHub nor LinkedIn profile link was detected.")
        suggestions.append(
            "Add links to your GitHub portfolio or LinkedIn profile so recruiters can review your work."
        )

    if 0 < len(extracted.skills) < 4:
        unclear_items.append(
            f"Only {len(extracted.skills)} skills were identified; your technical breadth may appear unclear."
        )
        suggestions.append(
            "List specific tools, languages, and frameworks you have used in coursework or projects."
        )

    if not suggestions:
        suggestions.append(
            "Core sections and measurable details are present. Tailor your summary and top project bullets to each target role."
        )

    return missing_sections, unclear_items, suggestions


def match_resume_to_role(skills: List[str], target_role: str) -> CareerMatchResult:
    """Compare listed resume skills against common role requirements with explainable output."""
    normalized_role = target_role.strip()
    matched_rubric_key = None
    for role_name in ROLE_SKILL_RUBRICS:
        if role_name.lower() == normalized_role.lower():
            matched_rubric_key = role_name
            break

    if matched_rubric_key is None:
        for role_name in ROLE_SKILL_RUBRICS:
            if any(word in normalized_role.lower() for word in role_name.lower().split()):
                matched_rubric_key = role_name
                break

    expected_skills = (
        ROLE_SKILL_RUBRICS[matched_rubric_key]
        if matched_rubric_key
        else ROLE_SKILL_RUBRICS["Full Stack Developer"]
    )

    student_lower = {skill.strip().lower(): skill.strip() for skill in skills if skill.strip()}
    expected_lower = {skill.lower() for skill in expected_skills}

    matched_skills = [
        skill for skill in expected_skills if skill.lower() in student_lower
    ]
    missing_skills = [
        skill for skill in expected_skills if skill.lower() not in student_lower
    ]
    additional_skills = [
        original
        for key, original in student_lower.items()
        if key not in expected_lower
    ]

    coverage = (
        round((len(matched_skills) / len(expected_skills)) * 100)
        if expected_skills
        else 0
    )

    recommendations: List[str] = []
    if missing_skills:
        top_missing = ", ".join(missing_skills[:4])
        recommendations.append(
            f"Prioritize building hands-on experience with {top_missing}, which commonly appear in {normalized_role} job descriptions."
        )
        recommendations.append(
            f"Add a portfolio project demonstrating {missing_skills[0]} and describe the concrete outcome on your resume."
        )
    else:
        recommendations.append(
            f"Your listed skills cover all {len(expected_skills)} baseline skills tracked for {normalized_role}. Emphasize depth and measurable project impact."
        )

    if matched_skills:
        recommendations.append(
            f"Highlight your matched strengths ({', '.join(matched_skills[:4])}) prominently near the top of your resume."
        )

    if matched_rubric_key is None:
        recommendations.append(
            f"No exact built-in rubric exists for '{normalized_role}', so baseline Full Stack engineering skills were used for comparison."
        )

    return CareerMatchResult(
        target_role=normalized_role,
        matched_skills=matched_skills,
        missing_skills=missing_skills,
        additional_skills=additional_skills[:12],
        coverage_percentage=coverage,
        expected_skill_count=len(expected_skills),
        recommendations=recommendations,
    )


def render_resume_pdf(title: str, template: str, content: ResumeContent) -> bytes:
    """Generate a clean, selectable-text ATS-friendly PDF from ResumeContent using PyMuPDF."""
    accent = (
        "#5b46b0" if template == "modern" else "#234a85" if template == "compact" else "#1f2437"
    )
    font_size = "9.5pt" if template == "compact" else "10.5pt"
    personal = content.personal

    contact_parts = [
        part
        for part in [
            personal.email,
            personal.phone,
            personal.location,
            personal.linkedin,
            personal.github,
            personal.portfolio,
        ]
        if part
    ]

    sections_html: List[str] = []

    if content.summary.strip():
        sections_html.append(
            f"<h2>Professional Summary</h2><p>{escape(content.summary.strip())}</p>"
        )

    if content.skills:
        skills_text = ", ".join(escape(skill) for skill in content.skills)
        sections_html.append(f"<h2>Technical Skills</h2><p>{skills_text}</p>")

    if content.experience:
        items = []
        for exp in content.experience:
            if not (exp.role or exp.organization or exp.description):
                continue
            header = " — ".join(
                escape(p) for p in [exp.role, exp.organization] if p
            )
            dur = f" <span class='muted'>({escape(exp.duration)})</span>" if exp.duration else ""
            desc = f"<p>{escape(exp.description)}</p>" if exp.description else ""
            items.append(f"<div class='entry'><h3>{header}{dur}</h3>{desc}</div>")
        if items:
            sections_html.append(f"<h2>Experience</h2>{''.join(items)}")

    if content.projects:
        items = []
        for proj in content.projects:
            if not (proj.name or proj.description):
                continue
            stack = f" <span class='muted'>| {escape(proj.tech_stack)}</span>" if proj.tech_stack else ""
            link = f" <span class='muted'>({escape(proj.link)})</span>" if proj.link else ""
            desc = f"<p>{escape(proj.description)}</p>" if proj.description else ""
            items.append(
                f"<div class='entry'><h3>{escape(proj.name)}{stack}{link}</h3>{desc}</div>"
            )
        if items:
            sections_html.append(f"<h2>Projects</h2>{''.join(items)}")

    if content.education:
        items = []
        for edu in content.education:
            if not (edu.institution or edu.degree):
                continue
            deg = " — ".join(
                escape(p) for p in [edu.degree, edu.field_of_study] if p
            )
            meta = " | ".join(
                escape(p)
                for p in [edu.institution, edu.graduation_year, f"GPA: {edu.gpa}" if edu.gpa else ""]
                if p
            )
            items.append(
                f"<div class='entry'><h3>{deg or escape(edu.institution)}</h3><p class='muted'>{meta}</p></div>"
            )
        if items:
            sections_html.append(f"<h2>Education</h2>{''.join(items)}")

    if content.certifications:
        items = []
        for cert in content.certifications:
            if not cert.name:
                continue
            meta = " — ".join(
                escape(p) for p in [cert.name, cert.issuer, cert.year] if p
            )
            items.append(f"<li>{meta}</li>")
        if items:
            sections_html.append(f"<h2>Certifications</h2><ul>{''.join(items)}</ul>")

    display_name = escape(personal.full_name or title or "Student Resume")
    headline_html = (
        f"<p class='headline'>{escape(personal.headline)}</p>"
        if personal.headline
        else ""
    )
    contact_html = (
        f"<p class='contact'>{'  •  '.join(escape(p) for p in contact_parts)}</p>"
        if contact_parts
        else ""
    )

    html = f"""
    <html>
      <head>
        <style>
          body {{
            font-family: sans-serif;
            font-size: {font_size};
            color: #1e2235;
            line-height: 1.45;
          }}
          h1 {{
            font-size: 20pt;
            margin: 0 0 4px 0;
            color: {accent};
          }}
          .headline {{
            font-size: 11pt;
            font-weight: bold;
            color: #3f4460;
            margin: 0 0 4px 0;
          }}
          .contact {{
            font-size: 9pt;
            color: #555a75;
            margin: 0 0 14px 0;
          }}
          h2 {{
            font-size: 11.5pt;
            color: {accent};
            text-transform: uppercase;
            letter-spacing: 0.6px;
            border-bottom: 1px solid #d7d9e6;
            padding-bottom: 3px;
            margin: 14px 0 6px 0;
          }}
          h3 {{
            font-size: 10.5pt;
            margin: 0 0 2px 0;
            color: #1e2235;
          }}
          p {{
            margin: 0 0 6px 0;
          }}
          .entry {{
            margin-bottom: 8px;
          }}
          .muted {{
            color: #5b607a;
            font-weight: normal;
          }}
          ul {{
            margin: 4px 0 6px 18px;
            padding: 0;
          }}
        </style>
      </head>
      <body>
        <h1>{display_name}</h1>
        {headline_html}
        {contact_html}
        {''.join(sections_html)}
      </body>
    </html>
    """

    story = pymupdf.Story(html=html)
    mediabox = pymupdf.paper_rect("letter")
    where = mediabox + (42, 42, -42, -42)

    buffer = io.BytesIO()
    writer = pymupdf.DocumentWriter(buffer)
    try:
        more = True
        while more:
            dev = writer.begin_page(mediabox)
            more, _ = story.place(where)
            story.draw(dev)
            writer.end_page()
    finally:
        writer.close()

    return buffer.getvalue()
