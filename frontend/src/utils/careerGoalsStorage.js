export const GOALS_STORAGE_KEY = "careermind_career_goals";
export const ROADMAP_STORAGE_KEY = "careermind_roadmap_tasks";

export const GOAL_PRIORITIES = ["Low", "Medium", "High"];
export const GOAL_STATUSES = ["Not Started", "In Progress", "Completed"];

export const TASK_CATEGORIES = [
  "Learning & Courses",
  "Projects & Portfolio",
  "Networking",
  "Resume & Applications",
  "Interview Prep",
  "Certifications",
];

export const TASK_STATUSES = ["Not Started", "In Progress", "Completed"];

export const INITIAL_GOAL_FORM = {
  targetRole: "",
  preferredIndustry: "",
  description: "",
  targetDate: "",
  priority: "Medium",
  status: "Not Started",
};

export const INITIAL_TASK_FORM = {
  title: "",
  description: "",
  category: "Learning & Courses",
  estimatedDuration: "",
  status: "Not Started",
  progress: 0,
};

export function createRecordId(prefix = "item") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function sanitizeGoalData(data) {
  return {
    targetRole: typeof data?.targetRole === "string" ? data.targetRole.trim() : "",
    preferredIndustry:
      typeof data?.preferredIndustry === "string"
        ? data.preferredIndustry.trim()
        : "",
    description:
      typeof data?.description === "string" ? data.description.trim() : "",
    targetDate: typeof data?.targetDate === "string" ? data.targetDate.trim() : "",
    priority: GOAL_PRIORITIES.includes(data?.priority) ? data.priority : "",
    status: GOAL_STATUSES.includes(data?.status) ? data.status : "",
  };
}

export function validateGoal(data, existingGoals = [], editingGoalId = null) {
  const errors = {};
  const cleaned = sanitizeGoalData(data);

  if (!cleaned.targetRole) {
    errors.targetRole = "Please enter a target job role.";
  } else if (cleaned.targetRole.length < 2) {
    errors.targetRole = "Target job role must be at least 2 characters.";
  } else {
    const duplicate = existingGoals.some(
      (goal) =>
        goal.id !== editingGoalId &&
        goal.targetRole.trim().toLowerCase() === cleaned.targetRole.toLowerCase()
    );
    if (duplicate) {
      errors.targetRole = "You already have a career goal for this role.";
    }
  }

  if (!cleaned.preferredIndustry) {
    errors.preferredIndustry = "Please enter a preferred industry.";
  }

  if (!cleaned.description) {
    errors.description = "Please enter a brief description for this goal.";
  } else if (cleaned.description.length > 300) {
    errors.description = "Goal description must be 300 characters or fewer.";
  }

  if (!cleaned.targetDate) {
    errors.targetDate = "Please select a target date.";
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(cleaned.targetDate)) {
    errors.targetDate = "Please enter a valid target date.";
  }

  if (!cleaned.priority) {
    errors.priority = "Please select a priority level.";
  }

  if (!cleaned.status) {
    errors.status = "Please select a goal status.";
  }

  return errors;
}

export function normalizeTaskProgress(status, rawProgress) {
  if (status === "Completed") {
    return 100;
  }
  if (status === "Not Started") {
    return 0;
  }
  const numeric = Number(rawProgress);
  if (Number.isNaN(numeric)) {
    return 0;
  }
  return Math.min(99, Math.max(0, Math.round(numeric)));
}

export function sanitizeTaskData(data) {
  const status = TASK_STATUSES.includes(data?.status) ? data.status : "";
  return {
    title: typeof data?.title === "string" ? data.title.trim() : "",
    description:
      typeof data?.description === "string" ? data.description.trim() : "",
    category: TASK_CATEGORIES.includes(data?.category) ? data.category : "",
    estimatedDuration:
      typeof data?.estimatedDuration === "string"
        ? data.estimatedDuration.trim()
        : "",
    status,
    progress: status ? normalizeTaskProgress(status, data?.progress) : 0,
  };
}

export function validateRoadmapTask(data) {
  const errors = {};
  const cleaned = sanitizeTaskData(data);

  if (!cleaned.title) {
    errors.title = "Please enter a task title.";
  } else if (cleaned.title.length < 2) {
    errors.title = "Task title must be at least 2 characters.";
  }

  if (!cleaned.category) {
    errors.category = "Please select a task category.";
  }

  if (!cleaned.estimatedDuration) {
    errors.estimatedDuration = "Please enter an estimated duration (e.g., 2 weeks).";
  }

  if (!cleaned.status) {
    errors.status = "Please select a task status.";
  }

  if (cleaned.description.length > 300) {
    errors.description = "Description must be 300 characters or fewer.";
  }

  const rawNum = Number(data?.progress);
  if (Number.isNaN(rawNum) || rawNum < 0 || rawNum > 100) {
    errors.progress = "Completion progress must be between 0 and 100.";
  }

  return errors;
}

export function calculateRoadmapProgress(tasks = []) {
  const totalTasks = tasks.length;
  if (totalTasks === 0) {
    return {
      totalTasks: 0,
      completedTasks: 0,
      percentage: 0,
    };
  }

  const completedTasks = tasks.filter((task) => task.status === "Completed").length;
  const percentage = Math.round((completedTasks / totalTasks) * 100);

  return {
    totalTasks,
    completedTasks,
    percentage,
  };
}

export function mapApiGoalToUi(apiGoal) {
  return {
    id: String(apiGoal.id),
    targetRole: apiGoal.target_role || "",
    preferredIndustry: apiGoal.industry || "",
    description: apiGoal.description || "",
    targetDate: apiGoal.target_date || "",
    priority: GOAL_PRIORITIES.includes(apiGoal.priority)
      ? apiGoal.priority
      : "Medium",
    status: GOAL_STATUSES.includes(apiGoal.status)
      ? apiGoal.status
      : "Not Started",
  };
}

export function mapFormToGoalPayload(formData) {
  const cleaned = sanitizeGoalData(formData);
  return {
    target_role: cleaned.targetRole,
    industry: cleaned.preferredIndustry,
    description: cleaned.description,
    target_date: cleaned.targetDate,
    priority: cleaned.priority,
    status: cleaned.status,
  };
}

export function mapApiTaskToUi(apiTask) {
  const status = TASK_STATUSES.includes(apiTask.status)
    ? apiTask.status
    : "Not Started";
  const derivedProgress =
    status === "Completed" ? 100 : status === "In Progress" ? 50 : 0;

  return {
    id: String(apiTask.id),
    goalId: String(apiTask.goal_id),
    title: apiTask.title || "",
    description: apiTask.description || "",
    category: TASK_CATEGORIES.includes(apiTask.category)
      ? apiTask.category
      : TASK_CATEGORIES[0],
    estimatedDuration: apiTask.duration || "",
    status,
    progress: derivedProgress,
  };
}

export function mapFormToTaskPayload(formData, goalId) {
  const cleaned = sanitizeTaskData(formData);
  const payload = {
    title: cleaned.title,
    description: cleaned.description || null,
    category: cleaned.category,
    duration: cleaned.estimatedDuration,
    status: cleaned.status,
  };

  if (goalId) {
    payload.goal_id = goalId;
  }

  return payload;
}

export function getGoalSummaryStats(goals = []) {
  const totalCount = goals.length;
  const completedCount = goals.filter((goal) => goal.status === "Completed").length;
  const activeCount = goals.filter((goal) => goal.status !== "Completed").length;

  return [
    {
      title: "Total Goals",
      value: String(totalCount),
      description:
        totalCount === 1
          ? "1 career goal saved"
          : `${totalCount} career goals saved`,
    },
    {
      title: "Active Goals",
      value: String(activeCount),
      description: "Not started or in progress",
    },
    {
      title: "Completed Goals",
      value: String(completedCount),
      description: "Milestones achieved",
    },
  ];
}

export function loadGoalsFromStorage() {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(GOALS_STORAGE_KEY);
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
        const cleaned = sanitizeGoalData(item);
        return {
          id: typeof item.id === "string" && item.id ? item.id : createRecordId("goal"),
          targetRole: cleaned.targetRole,
          preferredIndustry: cleaned.preferredIndustry,
          description: cleaned.description,
          targetDate: cleaned.targetDate,
          priority: cleaned.priority || "Medium",
          status: cleaned.status || "Not Started",
        };
      })
      .filter((goal) => goal.targetRole.length > 0);
  } catch {
    return [];
  }
}

export function saveGoalsToStorage(goals) {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    window.localStorage.setItem(GOALS_STORAGE_KEY, JSON.stringify(goals));
    return true;
  } catch {
    return false;
  }
}

export function loadRoadmapTasksFromStorage() {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(ROADMAP_STORAGE_KEY);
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
        const cleaned = sanitizeTaskData(item);
        return {
          id: typeof item.id === "string" && item.id ? item.id : createRecordId("task"),
          goalId: typeof item.goalId === "string" ? item.goalId : "",
          title: cleaned.title,
          description: cleaned.description,
          category: cleaned.category || TASK_CATEGORIES[0],
          estimatedDuration: cleaned.estimatedDuration,
          status: cleaned.status || "Not Started",
          progress: normalizeTaskProgress(cleaned.status || "Not Started", item.progress),
        };
      })
      .filter((task) => task.title.length > 0 && task.goalId.length > 0);
  } catch {
    return [];
  }
}

export function saveRoadmapTasksToStorage(tasks) {
  if (typeof window === "undefined" || !window.localStorage) {
    return false;
  }

  try {
    window.localStorage.setItem(ROADMAP_STORAGE_KEY, JSON.stringify(tasks));
    return true;
  } catch {
    return false;
  }
}

export function createDemoGoalAndRoadmap() {
  const goalId = createRecordId("goal");

  const demoGoal = {
    id: goalId,
    targetRole: "Frontend Software Engineer",
    preferredIndustry: "SaaS & Developer Tools",
    description:
      "Build production-grade React applications with accessible UI patterns and strong TypeScript fundamentals.",
    targetDate: "2027-06-30",
    priority: "High",
    status: "In Progress",
  };

  const demoTasks = [
    {
      id: createRecordId("task"),
      goalId,
      title: "Complete React component architecture & routing fundamentals",
      description: "Practice modular layouts, state management, and nested routes.",
      category: "Learning & Courses",
      estimatedDuration: "2 weeks",
      status: "Completed",
      progress: 100,
    },
    {
      id: createRecordId("task"),
      goalId,
      title: "Build a responsive full-stack portfolio project",
      description: "Design, implement, and deploy an accessible dashboard app.",
      category: "Projects & Portfolio",
      estimatedDuration: "4 weeks",
      status: "In Progress",
      progress: 50,
    },
    {
      id: createRecordId("task"),
      goalId,
      title: "Practice frontend technical & UI system interviews",
      description: "Review JavaScript fundamentals, DOM APIs, and component design.",
      category: "Interview Prep",
      estimatedDuration: "3 weeks",
      status: "Not Started",
      progress: 0,
    },
  ];

  return { demoGoal, demoTasks };
}
