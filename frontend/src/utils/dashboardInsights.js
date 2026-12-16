import { calculateRoadmapProgress } from "./careerGoalsStorage";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Today's date in local time as YYYY-MM-DD. */
export function getTodayIsoDate() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function isoToUtcMs(isoDate) {
  if (typeof isoDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return null;
  }
  const [year, month, day] = isoDate.split("-").map(Number);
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
    return isoDate || "";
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

/** Upcoming target dates of goals that are not yet completed. */
export function getUpcomingGoalDeadlines(goals = [], todayIso, limit = 3) {
  return goals
    .filter((goal) => goal.status !== "Completed")
    .map((goal) => ({ goal, daysLeft: getDaysUntil(goal.targetDate, todayIso) }))
    .filter((item) => item.daysLeft !== null && item.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, limit);
}
