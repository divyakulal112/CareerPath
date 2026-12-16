export const SKILLS_STORAGE_KEY = "careermind_student_skills";

export const SKILL_CATEGORIES = [
  "Technical",
  "Soft Skills",
  "Tools & Technologies",
];

export const PROFICIENCY_LEVELS = [
  "Beginner",
  "Intermediate",
  "Advanced",
];

export const INITIAL_SKILL_FORM = {
  name: "",
  category: "Technical",
  proficiency: "Beginner",
  description: "",
};

export function createSkillId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `skill-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeSkillData(data) {
  return {
    name: typeof data?.name === "string" ? data.name.trim() : "",
    category: SKILL_CATEGORIES.includes(data?.category)
      ? data.category
      : "",
    proficiency: PROFICIENCY_LEVELS.includes(data?.proficiency)
      ? data.proficiency
      : "",
    description:
      typeof data?.description === "string" ? data.description.trim() : "",
  };
}

export function validateSkill(data, existingSkills = [], editingId = null) {
  const errors = {};
  const cleaned = sanitizeSkillData(data);

  if (!cleaned.name) {
    errors.name = "Please enter a skill name.";
  } else if (cleaned.name.length < 2) {
    errors.name = "Skill name must be at least 2 characters.";
  } else {
    const duplicate = existingSkills.some(
      (skill) =>
        skill.id !== editingId &&
        skill.name.trim().toLowerCase() === cleaned.name.toLowerCase()
    );
    if (duplicate) {
      errors.name = "This skill is already in your inventory.";
    }
  }

  if (!cleaned.category) {
    errors.category = "Please select a valid category.";
  }

  if (!cleaned.proficiency) {
    errors.proficiency = "Please select a proficiency level.";
  }

  if (cleaned.description.length > 240) {
    errors.description = "Description must be 240 characters or fewer.";
  }

  return errors;
}

export function loadSkillsFromStorage() {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(SKILLS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item) => {
        const cleaned = sanitizeSkillData(item);
        return {
          id: typeof item.id === "string" && item.id ? item.id : createSkillId(),
          name: cleaned.name,
          category: cleaned.category || SKILL_CATEGORIES[0],
          proficiency: cleaned.proficiency || PROFICIENCY_LEVELS[0],
          description: cleaned.description,
        };
      })
      .filter((item) => item.name.length > 0);
  } catch {
    return [];
  }
}

export function saveSkillsToStorage(skills) {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    window.localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(skills));
    return true;
  } catch {
    return false;
  }
}

export function mapApiSkillToUi(apiSkill) {
  return {
    id: String(apiSkill.id),
    name: apiSkill.skill_name || "",
    category: SKILL_CATEGORIES.includes(apiSkill.category)
      ? apiSkill.category
      : SKILL_CATEGORIES[0],
    proficiency: PROFICIENCY_LEVELS.includes(apiSkill.proficiency)
      ? apiSkill.proficiency
      : PROFICIENCY_LEVELS[0],
    description: apiSkill.description || "",
  };
}

export function mapFormToSkillPayload(formData) {
  const cleaned = sanitizeSkillData(formData);
  return {
    skill_name: cleaned.name,
    category: cleaned.category,
    proficiency: cleaned.proficiency,
    description: cleaned.description || null,
  };
}

export function getSkillSummaryStats(skills) {
  const technicalCount = skills.filter((s) => s.category === "Technical").length;
  const softCount = skills.filter((s) => s.category === "Soft Skills").length;
  const toolsCount = skills.filter(
    (s) => s.category === "Tools & Technologies"
  ).length;

  return [
    {
      title: "Total Skills",
      value: String(skills.length),
      description:
        skills.length === 1
          ? "1 skill in your inventory"
          : `${skills.length} skills in your inventory`,
    },
    {
      title: "Technical",
      value: String(technicalCount),
      description: "Core technical abilities",
    },
    {
      title: "Soft Skills",
      value: String(softCount),
      description: "Communication & leadership",
    },
    {
      title: "Tools & Tech",
      value: String(toolsCount),
      description: "Software, libraries & platforms",
    },
  ];
}
