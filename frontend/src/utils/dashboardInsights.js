import { calculateRoadmapProgress } from "./careerGoalsStorage";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_VALID_YEAR = 2000;
const MAX_VALID_YEAR = 2050;
const DEFAULT_UPCOMING_GOAL_WINDOW_DAYS = 180;

/** Today's date in local time as YYYY-MM-DD. */
export function getTodayIsoDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Strictly validate and normalize a date string (YYYY-MM-DD or ISO timestamp)
 * into YYYY-MM-DD. Rejects malformed strings, impossible calendar dates (e.g. Feb 31),
 * and out-of-range/corrupted years (outside 2000..2050).
 */
export function normalizeIsoDate(rawDate) {
  if (typeof rawDate !== "string") {
    return null;
  }
  const trimmed = rawDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (
    year < MIN_VALID_YEAR ||
    year > MAX_VALID_YEAR ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function isoToUtcMs(isoDate) {
  const normalized = normalizeIsoDate(isoDate);
  if (!normalized) {
    return null;
  }
  const [year, month, day] = normalized.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole days from `todayIso` until `targetIso` (negative if overdue). */
export function getDaysUntil(targetIso, todayIso) {
  const target = isoToUtcMs(targetIso);
  const today = isoToUtcMs(todayIso);
  if (target === null || today === null) {
    return null;
  }
  return Math.round((target - today) / MS_PER_DAY);
}

export function formatDisplayDate(isoDate) {
  const ms = isoToUtcMs(isoDate);
  if (ms === null) {
    return "";
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(ms));
}

/** Roadmap progress for each active (not completed) goal. */
export function getActiveGoalProgress(goals = [], tasks = []) {
  return goals
    .filter((goal) => goal.status !== "Completed")
    .map((goal) => ({
      goal,
      progress: calculateRoadmapProgress(
        tasks.filter((task) => task.goalId === goal.id)
      ),
    }));
}

/** Next incomplete roadmap tasks for the most relevant goal. */
export function getRoadmapPreview(goals = [], tasks = [], limit = 3) {
  const focusGoal =
    goals.find((goal) => goal.status === "In Progress") ||
    goals.find((goal) => goal.status !== "Completed") ||
    null;

  if (!focusGoal) {
    return { goal: null, nextTasks: [], progress: null };
  }

  const goalTasks = tasks.filter((task) => task.goalId === focusGoal.id);
  return {
    goal: focusGoal,
    nextTasks: goalTasks
      .filter((task) => task.status !== "Completed")
      .slice(0, limit),
    progress: calculateRoadmapProgress(goalTasks),
  };
}

/** Upcoming target dates of goals that are not yet completed within a sensible horizon. */
export function getUpcomingGoalDeadlines(
  goals = [],
  todayIso,
  limit = 3,
  maxDays = DEFAULT_UPCOMING_GOAL_WINDOW_DAYS
) {
  return goals
    .filter((goal) => goal.status !== "Completed")
    .map((goal) => {
      const normalizedDate = normalizeIsoDate(goal.targetDate);
      const daysLeft = normalizedDate ? getDaysUntil(normalizedDate, todayIso) : null;
      return { goal, dateIso: normalizedDate, daysLeft };
    })
    .filter(
      (item) =>
        item.daysLeft !== null &&
        item.daysLeft >= 0 &&
        item.daysLeft <= maxDays
    )
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, limit);
}
