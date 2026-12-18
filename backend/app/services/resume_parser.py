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


MAX_RESUME_PAGES = 10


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
        pages_to_read = min(page_count, MAX_RESUME_PAGES)
        pages_text = []
        for idx in range(pages_to_read):
            page_text = doc[idx].get_text("text")
            if page_text and page_text.strip():
                pages_text.append(page_text.strip())
        full_text = "\n".join(pages_text).strip()
        return full_text, page_count
    finally:
        doc.close()


def prepare_resume_text_for_llm(raw_text: str, max_chars: int = 6000) -> str:
    """Compact extracted resume text by stripping redundant whitespace/footers before sending to Gemini."""
    if not raw_text:
        return ""

    cleaned_lines: List[str] = []
    blank_run = 0
    for raw_line in raw_text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        line = re.sub(r"[ \t]+", " ", raw_line).strip()
        if not line:
            blank_run += 1
            if blank_run <= 1 and cleaned_lines:
                cleaned_lines.append("")
            continue
        # Drop standalone page-number footers like "Page 1 of 2" or "1 / 2"
        if re.fullmatch(r"(?:page\s*)?\d+\s*(?:of|/)\s*\d+", line, flags=re.IGNORECASE):
            continue
        blank_run = 0
        cleaned_lines.append(line)

    compacted = "\n".join(cleaned_lines).strip()
    if len(compacted) <= max_chars:
        return compacted

    # Truncate cleanly on a line/word boundary so the model doesn't receive a broken token
    cutoff = compacted[:max_chars]
    last_nl = cutoff.rfind("\n")
    if last_nl > int(max_chars * 0.8):
        return cutoff[:last_nl].strip()
    return cutoff.rsplit(" ", 1)[0].strip()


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


_LANGUAGE_SKILLS = {
    "python", "javascript", "typescript", "java", "c", "c++", "c#", "go", "golang",
    "rust", "kotlin", "swift", "php", "ruby", "sql", "r", "scala", "html", "css",
    "html5", "css3", "bash", "shell", "dart",
}
_FRAMEWORK_SKILLS = {
    "react", "next.js", "nextjs", "vue", "angular", "svelte", "node.js", "nodejs",
    "express", "fastapi", "django", "flask", "spring", "spring boot", "tailwindcss",
    "tailwind", "bootstrap", "redux", "graphql", "rest", "rest api", "rest apis",
    "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch", "flutter",
}
_DATA_CLOUD_SKILLS = {
    "postgresql", "postgres", "mysql", "mongodb", "sqlite", "redis", "supabase",
    "firebase", "aws", "azure", "gcp", "google cloud", "docker", "kubernetes",
    "ci/cd", "github actions", "linux", "nginx", "git", "github", "postman",
    "jira", "figma", "power bi", "tableau", "excel", "vite", "webpack",
}


def _group_skills_for_resume(skills: List[str]) -> List[Tuple[str, List[str]]]:
    """Group skills into clean ATS-readable text categories when 6+ skills are present."""
    cleaned = [s.strip() for s in (skills or []) if isinstance(s, str) and s.strip()]
    if not cleaned:
        return []
    if len(cleaned) < 6:
        return [("", cleaned)]

    languages: List[str] = []
    frameworks: List[str] = []
    tools_cloud: List[str] = []
    other: List[str] = []

    for skill in cleaned:
        low = skill.lower()
        if low in _LANGUAGE_SKILLS:
            languages.append(skill)
        elif low in _FRAMEWORK_SKILLS:
            frameworks.append(skill)
        elif low in _DATA_CLOUD_SKILLS:
            tools_cloud.append(skill)
        else:
            other.append(skill)

    groups: List[Tuple[str, List[str]]] = []
    if languages:
        groups.append(("Languages", languages))
    if frameworks:
        groups.append(("Frameworks & Libraries", frameworks))
    if tools_cloud:
        groups.append(("Databases, Cloud & Tools", tools_cloud))
    if other:
        groups.append(("Core & Additional Skills", other))

    if len(groups) <= 1:
        return [("", cleaned)]
    return groups


def _format_description_blocks(description: str) -> str:
    """Render single-line text as a paragraph and multi-line/bulleted text as ATS-friendly bullets."""
    raw = (description or "").strip()
    if not raw:
        return ""
    lines = [
        re.sub(r"^[\-\*\u2022\u2023\u25E6]+\s*", "", line.strip())
        for line in raw.splitlines()
        if line.strip()
    ]
    if len(lines) <= 1:
        return f"<p class='body-text'>{escape(lines[0] if lines else raw)}</p>"
    bullets = "".join(f"<li>{escape(line)}</li>" for line in lines)
    return f"<ul class='bullets'>{bullets}</ul>"


def render_resume_pdf(title: str, template: str, content: ResumeContent) -> bytes:
    """Generate a publication-grade, ATS-readable A4 PDF matching the live preview templates."""
    tpl = "graduate" if template in {"graduate", "compact"} else (
        "modern" if template == "modern" else "classic"
    )
    personal = content.personal

    primary_contact = [
        part for part in [personal.email, personal.phone, personal.location] if part
    ]
    profile_links = [
        part for part in [personal.linkedin, personal.github, personal.portfolio] if part
    ]

    # Build individual semantic sections (only rendered if student entered real data)
    def _render_summary() -> str:
        if not content.summary.strip():
            return ""
        return (
            "<div class='section'>"
            "<h2>Professional Summary</h2>"
            f"<p class='body-text'>{escape(content.summary.strip())}</p>"
            "</div>"
        )

    def _render_skills() -> str:
        groups = _group_skills_for_resume(content.skills)
        if not groups:
            return ""
        rows: List[str] = []
        for label, items in groups:
            joined = ", ".join(escape(s) for s in items)
            if label:
                rows.append(
                    f"<p class='skill-line'><strong>{escape(label)}:</strong> {joined}</p>"
                )
            else:
                rows.append(f"<p class='skill-line'>{joined}</p>")
        heading = "Skills" if tpl == "graduate" else "Technical Skills"
        return f"<div class='section'><h2>{heading}</h2>{''.join(rows)}</div>"

    def _render_education() -> str:
        entries: List[str] = []
        for edu in content.education:
            if not (edu.institution or edu.degree or edu.field_of_study):
                continue
            degree_line = " in ".join(
                escape(p) for p in [edu.degree, edu.field_of_study] if p
            )
            primary = degree_line or escape(edu.institution)
            right_meta = escape(edu.graduation_year) if edu.graduation_year else ""
            sub_parts = []
            if degree_line and edu.institution:
                sub_parts.append(escape(edu.institution))
            if edu.gpa:
                sub_parts.append(f"GPA: {escape(edu.gpa)}")
            sub_html = (
                f"<p class='entry-sub'>{'  |  '.join(sub_parts)}</p>"
                if sub_parts
                else ""
            )
            entries.append(
                "<div class='entry'>"
                "<table class='row-head'><tr>"
                f"<td class='row-left'><strong>{primary}</strong></td>"
                f"<td class='row-right'>{right_meta}</td>"
                "</tr></table>"
                f"{sub_html}"
                "</div>"
            )
        if not entries:
            return ""
        return f"<div class='section'><h2>Education</h2>{''.join(entries)}</div>"

    def _render_projects() -> str:
        entries: List[str] = []
        for proj in content.projects:
            if not (proj.name or proj.description):
                continue
            proj_title = escape(proj.name or "Project")
            right_meta = escape(proj.tech_stack) if proj.tech_stack else ""
            link_html = (
                f"<p class='entry-link'>{escape(proj.link)}</p>"
                if proj.link
                else ""
            )
            desc_html = _format_description_blocks(proj.description)
            entries.append(
                "<div class='entry'>"
                "<table class='row-head'><tr>"
                f"<td class='row-left'><strong>{proj_title}</strong></td>"
                f"<td class='row-right'>{right_meta}</td>"
                "</tr></table>"
                f"{link_html}{desc_html}"
                "</div>"
            )
        if not entries:
            return ""
        return f"<div class='section'><h2>Projects</h2>{''.join(entries)}</div>"

    def _render_experience() -> str:
        entries: List[str] = []
        for exp in content.experience:
            if not (exp.role or exp.organization or exp.description):
                continue
            role_part = escape(exp.role) if exp.role else escape(exp.organization)
            org_part = (
                f" <span class='org-sep'>|</span> <span class='org-name'>{escape(exp.organization)}</span>"
                if exp.role and exp.organization
                else ""
            )
            right_meta = escape(exp.duration) if exp.duration else ""
            desc_html = _format_description_blocks(exp.description)
            entries.append(
                "<div class='entry'>"
                "<table class='row-head'><tr>"
                f"<td class='row-left'><strong>{role_part}</strong>{org_part}</td>"
                f"<td class='row-right'>{right_meta}</td>"
                "</tr></table>"
                f"{desc_html}"
                "</div>"
            )
        if not entries:
            return ""
        heading = "Internships & Experience" if tpl == "graduate" else "Experience"
        return f"<div class='section'><h2>{heading}</h2>{''.join(entries)}</div>"

    def _render_certifications() -> str:
        items: List[str] = []
        for cert in content.certifications:
            if not cert.name:
                continue
            left_parts = [escape(cert.name)]
            if cert.issuer:
                left_parts.append(f"<span class='muted'>— {escape(cert.issuer)}</span>")
            right_meta = escape(cert.year) if cert.year else ""
            items.append(
                "<table class='row-head cert-row'><tr>"
                f"<td class='row-left'>{' '.join(left_parts)}</td>"
                f"<td class='row-right'>{right_meta}</td>"
                "</tr></table>"
            )
        if not items:
            return ""
        heading = "Certifications & Achievements" if tpl == "graduate" else "Certifications"
        return f"<div class='section'><h2>{heading}</h2>{''.join(items)}</div>"

    # Section order tailored to each template
    if tpl == "graduate":
        ordered_sections = [
            _render_summary(),
            _render_education(),
            _render_skills(),
            _render_projects(),
            _render_experience(),
            _render_certifications(),
        ]
    elif tpl == "modern":
        ordered_sections = [
            _render_summary(),
            _render_experience(),
            _render_projects(),
            _render_skills(),
            _render_education(),
            _render_certifications(),
        ]
    else:  # classic
        ordered_sections = [
            _render_summary(),
            _render_education(),
            _render_experience(),
            _render_projects(),
            _render_skills(),
            _render_certifications(),
        ]

    # Template-specific typography & restrained editorial accents
    if tpl == "modern":
        accent = "#6E61A6"
        header_align = "left"
        header_border = "border-top: 3pt solid #8175B8; padding-top: 10pt; border-bottom: 0.75pt solid #DEDAE8; padding-bottom: 10pt;"
        h2_border = "border-bottom: 0.75pt solid #DDD8EA;"
        font_family = "sans-serif"
    elif tpl == "graduate":
        accent = "#334E73"
        header_align = "left"
        header_border = "border-left: 3pt solid #5B769C; padding-left: 11pt; padding-bottom: 4pt;"
        h2_border = "border-bottom: 1pt solid #C8D4E6;"
        font_family = "sans-serif"
    else:  # classic
        accent = "#1E2433"
        header_align = "center"
        header_border = "border-bottom: 1.25pt solid #292936; padding-bottom: 10pt;"
        h2_border = "border-bottom: 0.85pt solid #292936;"
        font_family = "sans-serif"

    display_name = escape(personal.full_name or title or "Student Resume")
    headline_html = (
        f"<p class='headline'>{escape(personal.headline)}</p>"
        if personal.headline
        else ""
    )
    all_contacts = primary_contact + profile_links
    if tpl == "classic":
        contact_html = (
            f"<p class='contact'>{'  |  '.join(escape(p) for p in all_contacts)}</p>"
            if all_contacts
            else ""
        )
    else:
        c_lines: List[str] = []
        if primary_contact:
            c_lines.append(
                f"<p class='contact'>{'  ·  '.join(escape(p) for p in primary_contact)}</p>"
            )
        if profile_links:
            c_lines.append(
                f"<p class='contact contact-links'>{'  ·  '.join(escape(p) for p in profile_links)}</p>"
            )
        contact_html = "".join(c_lines)

    html = f"""
    <html>
      <head>
        <style>
          body {{
            font-family: {font_family};
            font-size: 9.75pt;
            color: #292936;
            line-height: 1.42;
            font-variant-ligatures: none;
          }}
          .header {{
            text-align: {header_align};
            margin-bottom: 12pt;
            {header_border}
          }}
          h1 {{
            font-size: 19pt;
            font-weight: bold;
            letter-spacing: -0.3pt;
            margin: 0 0 3pt 0;
            color: {accent};
          }}
          .headline {{
            font-size: 10.5pt;
            font-weight: 600;
            color: #4B4B5E;
            margin: 0 0 5pt 0;
          }}
          .contact {{
            font-size: 8.75pt;
            color: #5C5C6E;
            margin: 0 0 2pt 0;
          }}
          .contact-links {{
            color: #476082;
          }}
          .section {{
            margin-top: 10pt;
          }}
          h2 {{
            font-size: 10pt;
            font-weight: bold;
            color: {accent};
            text-transform: uppercase;
            letter-spacing: 0.9pt;
            {h2_border}
            padding-bottom: 3pt;
            margin: 0 0 7pt 0;
            page-break-after: avoid;
            break-after: avoid;
          }}
          .entry {{
            margin-bottom: 8pt;
            page-break-inside: avoid;
            break-inside: avoid;
          }}
          .row-head {{
            width: 100%;
            border-collapse: collapse;
            margin: 0 0 2pt 0;
          }}
          .row-head td {{
            padding: 0;
            vertical-align: baseline;
          }}
          .row-left {{
            font-size: 10pt;
            color: #292936;
          }}
          .row-right {{
            text-align: right;
            font-size: 8.75pt;
            color: #626275;
            white-space: nowrap;
            padding-left: 10pt;
          }}
          .org-sep {{
            color: #9A9AAC;
          }}
          .org-name {{
            color: #4A4A5E;
            font-weight: normal;
          }}
          .entry-sub {{
            font-size: 9pt;
            color: #5C5C6E;
            margin: 0 0 2pt 0;
          }}
          .entry-link {{
            font-size: 8.5pt;
            color: #476082;
            margin: 0 0 3pt 0;
          }}
          .body-text {{
            margin: 2pt 0 3pt 0;
            color: #2E2E3D;
          }}
          .skill-line {{
            margin: 0 0 3.5pt 0;
            color: #2E2E3D;
          }}
          .bullets {{
            margin: 2pt 0 3pt 14pt;
            padding: 0;
          }}
          .bullets li {{
            margin: 0 0 2.5pt 0;
            color: #2E2E3D;
          }}
          .cert-row {{
            margin-bottom: 4pt;
          }}
          .muted {{
            color: #5C5C6E;
          }}
        </style>
      </head>
      <body>
        <div class='header'>
          <h1>{display_name}</h1>
          {headline_html}
          {contact_html}
        </div>
        {''.join(s for s in ordered_sections if s)}
      </body>
    </html>
    """

    story = pymupdf.Story(html=html)
    mediabox = pymupdf.paper_rect("a4")  # True A4: 595 x 842 pt
    where = mediabox + (44, 40, -44, -40)

    buffer = io.BytesIO()
    writer = pymupdf.DocumentWriter(buffer)
    try:
        more = True
        pages_written = 0
        while more and pages_written < 10:
            more, filled = story.place(where)
            if pages_written > 0 and pymupdf.Rect(filled).is_empty:
                break
            dev = writer.begin_page(mediabox)
            story.draw(dev)
            writer.end_page()
            pages_written += 1
    finally:
        writer.close()

    return buffer.getvalue()
