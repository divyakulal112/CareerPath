export const PROFILE_STORAGE_KEY = "careermind_student_profile";

export const EDUCATION_LEVELS = [
  "High School",
  "Diploma",
  "Bachelor's Degree",
  "Master's Degree",
  "PhD / Doctorate",
  "Other",
];

export const INITIAL_PROFILE = {
  educationLevel: "",
  courseName: "",
  specialization: "",
  graduationYear: "",
  technicalSkills: "",
  areasOfInterest: "",
  targetCareerRole: "",
};

export const PROFILE_FIELDS = [
  "educationLevel",
  "courseName",
  "specialization",
  "graduationYear",
  "technicalSkills",
  "areasOfInterest",
  "targetCareerRole",
];

export function parseCommaSeparatedList(value) {
  if (!value || typeof value !== "string") {
    return [];
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function sanitizeProfileData(data) {
  return PROFILE_FIELDS.reduce((acc, field) => {
    acc[field] = typeof data?.[field] === "string" ? data[field].trim() : "";
    return acc;
  }, {});
}

export function validateProfile(data) {
  const errors = {};
  const cleaned = sanitizeProfileData(data);

  if (!cleaned.educationLevel) {
    errors.educationLevel = "Please select your education level.";
  }

  if (!cleaned.courseName) {
    errors.courseName = "Please enter your course name.";
  }

  if (!cleaned.specialization) {
    errors.specialization = "Please enter your specialization.";
  }

  if (!cleaned.graduationYear) {
    errors.graduationYear = "Please enter your graduation year.";
  } else {
    const maxYear = new Date().getFullYear() + 10;
    if (!/^\d{4}$/.test(cleaned.graduationYear)) {
      errors.graduationYear = "Graduation year must be a 4-digit year (e.g., 2027).";
    } else {
      const yearNum = Number(cleaned.graduationYear);
      if (yearNum < 1980 || yearNum > maxYear) {
        errors.graduationYear = `Enter a graduation year between 1980 and ${maxYear}.`;
      }
    }
  }

  if (parseCommaSeparatedList(cleaned.technicalSkills).length === 0) {
    errors.technicalSkills = "Please enter at least one technical skill.";
  }

  if (parseCommaSeparatedList(cleaned.areasOfInterest).length === 0) {
    errors.areasOfInterest = "Please enter at least one area of interest.";
  }

  if (!cleaned.targetCareerRole) {
    errors.targetCareerRole = "Please enter your target career role.";
  }

  return errors;
}

export function getProfileCompletion(data) {
  const totalFields = PROFILE_FIELDS.length;
  const completedFields = PROFILE_FIELDS.filter((field) => {
    if (field === "technicalSkills" || field === "areasOfInterest") {
      return parseCommaSeparatedList(data?.[field]).length > 0;
    }
    return typeof data?.[field] === "string" && data[field].trim().length > 0;
  }).length;

  const percentage = Math.round((completedFields / totalFields) * 100);

  return {
    completedFields,
    totalFields,
    percentage,
  };
}

export function loadEducationLevelForUser(userId) {
  if (!userId || typeof window === "undefined" || !window.localStorage) {
    return "";
  }
  try {
    return window.localStorage.getItem(`${PROFILE_STORAGE_KEY}_edu_${userId}`) || "";
  } catch {
    return "";
  }
}

export function saveEducationLevelForUser(userId, educationLevel) {
  if (!userId || typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    if (educationLevel) {
      window.localStorage.setItem(
        `${PROFILE_STORAGE_KEY}_edu_${userId}`,
        educationLevel
      );
    }
  } catch {
    // Ignore optional local preference errors
  }
}

export function mapApiProfileToForm(apiProfile, userId) {
  if (!apiProfile) {
    return INITIAL_PROFILE;
  }

  const interestsList = Array.isArray(apiProfile.interests)
    ? apiProfile.interests
    : [];
  const skillsList = Array.isArray(apiProfile.technical_skills)
    ? apiProfile.technical_skills
    : [];

  return {
    educationLevel: loadEducationLevelForUser(userId),
    courseName: apiProfile.course || "",
    specialization: apiProfile.specialization || "",
    graduationYear:
      apiProfile.graduation_year !== null &&
      apiProfile.graduation_year !== undefined
        ? String(apiProfile.graduation_year)
        : "",
    technicalSkills: skillsList.join(", "),
    areasOfInterest: interestsList.join(", "),
    targetCareerRole: apiProfile.target_role || "",
  };
}

export function mapFormToApiPayload(formData, fullName) {
  const cleaned = sanitizeProfileData(formData);
  const payload = {
    course: cleaned.courseName,
    specialization: cleaned.specialization,
    graduation_year: Number(cleaned.graduationYear),
    target_role: cleaned.targetCareerRole,
    interests: parseCommaSeparatedList(cleaned.areasOfInterest),
    technical_skills: parseCommaSeparatedList(cleaned.technicalSkills),
  };

  if (typeof fullName === "string" && fullName.trim()) {
    payload.full_name = fullName.trim();
  }

  return payload;
}

export function loadProfileFromStorage() {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    return {
      ...INITIAL_PROFILE,
      ...sanitizeProfileData(parsed),
    };
  } catch {
    return null;
  }
}

export function saveProfileToStorage(profileData) {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    const sanitized = sanitizeProfileData(profileData);
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}
