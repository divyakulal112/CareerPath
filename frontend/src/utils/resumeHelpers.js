export const RESUME_TEMPLATES = [
  {
    id: "classic",
    label: "Classic Professional",
    shortLabel: "Classic",
    description:
      "Traditional, clean single-column layout trusted by recruiters and ATS.",
  },
  {
    id: "modern",
    label: "Modern Minimal",
    shortLabel: "Modern",
    description:
      "Elegant typography with subtle muted lavender accents and crisp dividers.",
  },
  {
    id: "graduate",
    label: "Contemporary Graduate",
    shortLabel: "Graduate",
    description:
      "Built for students and fresh graduates—highlights education, skills, and projects first.",
  },
];

export function normalizeTemplateId(template) {
  if (template === "compact" || template === "graduate") return "graduate";
  if (template === "modern") return "modern";
  return "classic";
}

const LANGUAGE_SKILLS = new Set([
  "python", "javascript", "typescript", "java", "c", "c++", "c#", "go", "golang",
  "rust", "kotlin", "swift", "php", "ruby", "sql", "r", "scala", "html", "css",
  "html5", "css3", "bash", "shell", "dart",
]);

const FRAMEWORK_SKILLS = new Set([
  "react", "next.js", "nextjs", "vue", "angular", "svelte", "node.js", "nodejs",
  "express", "fastapi", "django", "flask", "spring", "spring boot", "tailwindcss",
  "tailwind", "bootstrap", "redux", "graphql", "rest", "rest api", "rest apis",
  "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch", "flutter",
]);

const DATA_CLOUD_SKILLS = new Set([
  "postgresql", "postgres", "mysql", "mongodb", "sqlite", "redis", "supabase",
  "firebase", "aws", "azure", "gcp", "google cloud", "docker", "kubernetes",
  "ci/cd", "github actions", "linux", "nginx", "git", "github", "postman",
  "jira", "figma", "power bi", "tableau", "excel", "vite", "webpack",
]);

export function groupSkillsForResume(skills = []) {
  const cleaned = (skills || [])
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);
  if (cleaned.length === 0) return [];
  if (cleaned.length < 6) {
    return [{ label: "", items: cleaned }];
  }

  const languages = [];
  const frameworks = [];
  const toolsCloud = [];
  const other = [];

  for (const skill of cleaned) {
    const low = skill.toLowerCase();
    if (LANGUAGE_SKILLS.has(low)) {
      languages.push(skill);
    } else if (FRAMEWORK_SKILLS.has(low)) {
      frameworks.push(skill);
    } else if (DATA_CLOUD_SKILLS.has(low)) {
      toolsCloud.push(skill);
    } else {
      other.push(skill);
    }
  }

  const groups = [];
  if (languages.length) groups.push({ label: "Languages", items: languages });
  if (frameworks.length)
    groups.push({ label: "Frameworks & Libraries", items: frameworks });
  if (toolsCloud.length)
    groups.push({ label: "Databases, Cloud & Tools", items: toolsCloud });
  if (other.length)
    groups.push({ label: "Core & Additional Skills", items: other });

  if (groups.length <= 1) {
    return [{ label: "", items: cleaned }];
  }
  return groups;
}

export function parseDescriptionBullets(description = "") {
  const raw = (description || "").trim();
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*\u2022\u2023\u25E6]+\s*/, ""))
    .filter(Boolean);
}

export const TARGET_ROLES = [
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "Python Developer",
  "Data Analyst",
  "Machine Learning Engineer",
  "DevOps Engineer",
  "UI/UX Designer",
];

export const MAX_PDF_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function createEmptyEducation() {
  return {
    institution: "",
    degree: "",
    field_of_study: "",
    graduation_year: "",
    gpa: "",
  };
}

export function createEmptyProject() {
  return {
    name: "",
    tech_stack: "",
    link: "",
    description: "",
  };
}

export function createEmptyExperience() {
  return {
    role: "",
    organization: "",
    duration: "",
    description: "",
  };
}

export function createEmptyCertification() {
  return {
    name: "",
    issuer: "",
    year: "",
  };
}

export function createInitialResumeContent() {
  return {
    personal: {
      full_name: "",
      headline: "",
      email: "",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      portfolio: "",
    },
    summary: "",
    education: [createEmptyEducation()],
    skills: [],
    projects: [createEmptyProject()],
    experience: [createEmptyExperience()],
    certifications: [createEmptyCertification()],
  };
}

export function normalizeResumeContent(raw) {
  const base = createInitialResumeContent();
  if (!raw || typeof raw !== "object") {
    return base;
  }

  return {
    personal: {
      ...base.personal,
      ...(raw.personal || {}),
    },
    summary: typeof raw.summary === "string" ? raw.summary : "",
    education:
      Array.isArray(raw.education) && raw.education.length > 0
        ? raw.education.map((item) => ({ ...createEmptyEducation(), ...item }))
        : [createEmptyEducation()],
    skills: Array.isArray(raw.skills)
      ? raw.skills.map((s) => String(s).trim()).filter(Boolean)
      : [],
    projects:
      Array.isArray(raw.projects) && raw.projects.length > 0
        ? raw.projects.map((item) => ({ ...createEmptyProject(), ...item }))
        : [createEmptyProject()],
    experience:
      Array.isArray(raw.experience) && raw.experience.length > 0
        ? raw.experience.map((item) => ({ ...createEmptyExperience(), ...item }))
        : [createEmptyExperience()],
    certifications:
      Array.isArray(raw.certifications) && raw.certifications.length > 0
        ? raw.certifications.map((item) => ({
            ...createEmptyCertification(),
            ...item,
          }))
        : [createEmptyCertification()],
  };
}

export function parseSkillsInput(text) {
  if (!text) return [];
  const seen = new Set();
  const result = [];
  for (const part of text.split(/[,|\n]+/)) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed.toLowerCase())) {
      seen.add(trimmed.toLowerCase());
      result.push(trimmed);
    }
  }
  return result;
}

export function validateResumeDraft(title, content) {
  const errors = {};
  if (!title || title.trim().length < 2) {
    errors.title = "Please enter a resume title (at least 2 characters).";
  }
  if (!content?.personal?.full_name?.trim()) {
    errors.full_name = "Full name is required for your resume header.";
  }
  return errors;
}

export function validatePdfFile(file) {
  if (!file) {
    return "Please select a PDF file to analyze.";
  }
  const lowerName = (file.name || "").toLowerCase();
  const isPdfType =
    file.type === "application/pdf" ||
    file.type === "" ||
    lowerName.endsWith(".pdf");
  if (!isPdfType || !lowerName.endsWith(".pdf")) {
    return "Only PDF files (.pdf) are supported.";
  }
  if (file.size === 0) {
    return "Selected PDF file is empty.";
  }
  if (file.size > MAX_PDF_SIZE_BYTES) {
    return "PDF file exceeds the 5 MB size limit.";
  }
  return null;
}

export function formatShortDate(isoValue) {
  if (!isoValue) return "Recently";
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return "Recently";
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function calculateResumeCompletion(content) {
  const personal = content?.personal || {};
  const checks = [
    {
      id: "personal",
      label: "Personal Info",
      done: Boolean(personal.full_name?.trim() && (personal.email?.trim() || personal.phone?.trim())),
    },
    {
      id: "summary",
      label: "Summary",
      done: Boolean(content?.summary?.trim()),
    },
    {
      id: "skills",
      label: "Skills",
      done: Array.isArray(content?.skills) && content.skills.length > 0,
    },
    {
      id: "education",
      label: "Education",
      done:
        Array.isArray(content?.education) &&
        content.education.some((e) => e.institution?.trim() || e.degree?.trim()),
    },
    {
      id: "projects",
      label: "Projects",
      done:
        Array.isArray(content?.projects) &&
        content.projects.some((p) => p.name?.trim() || p.description?.trim()),
    },
    {
      id: "experience",
      label: "Experience",
      done:
        Array.isArray(content?.experience) &&
        content.experience.some((e) => e.role?.trim() || e.organization?.trim()),
    },
    {
      id: "certifications",
      label: "Certifications",
      done:
        Array.isArray(content?.certifications) &&
        content.certifications.some((c) => c.name?.trim()),
    },
  ];

  const completedCount = checks.filter((item) => item.done).length;
  const percentage = Math.round((completedCount / checks.length) * 100);

  return {
    checks,
    completedCount,
    totalCount: checks.length,
    percentage,
  };
}
