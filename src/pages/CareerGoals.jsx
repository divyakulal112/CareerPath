import { useEffect, useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import GoalForm from "../components/careerGoals/GoalForm";
import GoalControls from "../components/careerGoals/GoalControls";
import GoalCard from "../components/careerGoals/GoalCard";
import RoadmapSection from "../components/careerGoals/RoadmapSection";
import {
  INITIAL_GOAL_FORM,
  INITIAL_TASK_FORM,
  calculateRoadmapProgress,
  createDemoGoalAndRoadmap,
  createRecordId,
  getGoalSummaryStats,
  loadGoalsFromStorage,
  loadRoadmapTasksFromStorage,
  normalizeTaskProgress,
  sanitizeGoalData,
  sanitizeTaskData,
  saveGoalsToStorage,
  saveRoadmapTasksToStorage,
  validateGoal,
  validateRoadmapTask,
} from "../utils/careerGoalsStorage";

function CareerGoals() {
  const [goals, setGoals] = useState(() => loadGoalsFromStorage());
  const [roadmapTasks, setRoadmapTasks] = useState(() =>
    loadRoadmapTasksFromStorage()
  );
  const [selectedGoalId, setSelectedGoalId] = useState(null);

  const [goalFormData, setGoalFormData] = useState(INITIAL_GOAL_FORM);
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [goalErrors, setGoalErrors] = useState({});
  const [goalMessage, setGoalMessage] = useState(null);
  const [pendingDeleteGoalId, setPendingDeleteGoalId] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");

  const [taskFormData, setTaskFormData] = useState(INITIAL_TASK_FORM);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [taskErrors, setTaskErrors] = useState({});
  const [roadmapMessage, setRoadmapMessage] = useState(null);
  const [pendingDeleteTaskId, setPendingDeleteTaskId] = useState(null);

  useEffect(() => {
    saveGoalsToStorage(goals);
  }, [goals]);

  useEffect(() => {
    saveRoadmapTasksToStorage(roadmapTasks);
  }, [roadmapTasks]);

  const effectiveSelectedGoalId = goals.some((g) => g.id === selectedGoalId)
    ? selectedGoalId
    : goals[0]?.id ?? null;

  const selectedGoal =
    goals.find((goal) => goal.id === effectiveSelectedGoalId) ?? null;

  const summaryStats = getGoalSummaryStats(goals);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredGoals = goals.filter((goal) => {
    const matchesStatus =
      statusFilter === "All" || goal.status === statusFilter;
    const matchesPriority =
      priorityFilter === "All" || goal.priority === priorityFilter;
    const matchesQuery =
      goal.targetRole.toLowerCase().includes(normalizedQuery) ||
      goal.preferredIndustry.toLowerCase().includes(normalizedQuery) ||
      goal.description.toLowerCase().includes(normalizedQuery);
    return matchesStatus && matchesPriority && matchesQuery;
  });

  const selectedGoalTasks = roadmapTasks.filter(
    (task) => task.goalId === effectiveSelectedGoalId
  );
  const selectedGoalProgress = calculateRoadmapProgress(selectedGoalTasks);

  function handleGoalFormChange(event) {
    const { name, value } = event.target;

    setGoalFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (goalErrors[name]) {
      setGoalErrors((prev) => {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      });
    }

    if (goalMessage) {
      setGoalMessage(null);
    }
  }

  function handleSubmitGoal(event) {
    event.preventDefault();

    const cleaned = sanitizeGoalData(goalFormData);
    const validationErrors = validateGoal(cleaned, goals, editingGoalId);

    if (Object.keys(validationErrors).length > 0) {
      setGoalErrors(validationErrors);
      setGoalMessage({
        type: "error",
        text: "Please fix the highlighted career goal fields before saving.",
      });
      return;
    }

    if (editingGoalId) {
      setGoals((prev) =>
        prev.map((goal) =>
          goal.id === editingGoalId ? { ...goal, ...cleaned } : goal
        )
      );
      setGoalMessage({
        type: "success",
        text: `Updated career goal "${cleaned.targetRole}".`,
      });
    } else {
      const newGoal = {
        id: createRecordId("goal"),
        ...cleaned,
      };
      setGoals((prev) => [newGoal, ...prev]);
      setSelectedGoalId(newGoal.id);
      setGoalMessage({
        type: "success",
        text: `Added career goal "${cleaned.targetRole}".`,
      });
    }

    setGoalFormData(INITIAL_GOAL_FORM);
    setEditingGoalId(null);
    setGoalErrors({});
  }

  function handleStartEditGoal(goal) {
    setGoalFormData({
      targetRole: goal.targetRole,
      preferredIndustry: goal.preferredIndustry,
      description: goal.description,
      targetDate: goal.targetDate,
      priority: goal.priority,
      status: goal.status,
    });
    setEditingGoalId(goal.id);
    setGoalErrors({});
    setPendingDeleteGoalId(null);
    setGoalMessage(null);
  }

  function handleCancelEditGoal() {
    setGoalFormData(INITIAL_GOAL_FORM);
    setEditingGoalId(null);
    setGoalErrors({});
    setGoalMessage(null);
  }

  function handleRequestDeleteGoal(goalId) {
    setPendingDeleteGoalId(goalId);
    setGoalMessage(null);
  }

  function handleConfirmDeleteGoal(goalId) {
    const targetGoal = goals.find((goal) => goal.id === goalId);
    setGoals((prev) => prev.filter((goal) => goal.id !== goalId));
    setRoadmapTasks((prev) => prev.filter((task) => task.goalId !== goalId));
    setPendingDeleteGoalId(null);

    if (editingGoalId === goalId) {
      setGoalFormData(INITIAL_GOAL_FORM);
      setEditingGoalId(null);
      setGoalErrors({});
    }

    if (effectiveSelectedGoalId === goalId) {
      setTaskFormData(INITIAL_TASK_FORM);
      setEditingTaskId(null);
      setTaskErrors({});
      setPendingDeleteTaskId(null);
      setRoadmapMessage(null);
    }

    setGoalMessage({
      type: "success",
      text: targetGoal
        ? `Deleted "${targetGoal.targetRole}" and its roadmap tasks.`
        : "Career goal deleted.",
    });
  }

  function handleCancelDeleteGoal() {
    setPendingDeleteGoalId(null);
  }

  function handleClearGoalFilters() {
    setSearchQuery("");
    setStatusFilter("All");
    setPriorityFilter("All");
  }

  function handleSelectGoal(goalId) {
    setSelectedGoalId(goalId);
    setTaskFormData(INITIAL_TASK_FORM);
    setEditingTaskId(null);
    setTaskErrors({});
    setPendingDeleteTaskId(null);
    setRoadmapMessage(null);
  }

  function handleLoadDemoData() {
    const { demoGoal, demoTasks } = createDemoGoalAndRoadmap();
    setGoals([demoGoal]);
    setRoadmapTasks(demoTasks);
    setSelectedGoalId(demoGoal.id);
    setGoalMessage({
      type: "success",
      text: "Loaded example career goal and roadmap tasks.",
    });
  }

  function handleTaskFormChange(event) {
    const { name, value } = event.target;

    setTaskFormData((prev) => {
      if (name === "status") {
        const nextProgress =
          value === "Completed"
            ? 100
            : value === "Not Started"
            ? 0
            : prev.progress === 0 || prev.progress === 100
            ? 50
            : prev.progress;
        return {
          ...prev,
          status: value,
          progress: nextProgress,
        };
      }

      if (name === "progress") {
        return {
          ...prev,
          progress: normalizeTaskProgress(prev.status, value),
        };
      }

      return {
        ...prev,
        [name]: value,
      };
    });

    if (taskErrors[name]) {
      setTaskErrors((prev) => {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      });
    }

    if (roadmapMessage) {
      setRoadmapMessage(null);
    }
  }

  function handleSubmitTask(event) {
    event.preventDefault();

    if (!effectiveSelectedGoalId) {
      return;
    }

    const cleaned = sanitizeTaskData(taskFormData);
    const validationErrors = validateRoadmapTask(taskFormData);

    if (Object.keys(validationErrors).length > 0) {
      setTaskErrors(validationErrors);
      setRoadmapMessage({
        type: "error",
        text: "Please fix the highlighted roadmap task fields before saving.",
      });
      return;
    }

    if (editingTaskId) {
      setRoadmapTasks((prev) =>
        prev.map((task) =>
          task.id === editingTaskId ? { ...task, ...cleaned } : task
        )
      );
      setRoadmapMessage({
        type: "success",
        text: `Updated task "${cleaned.title}".`,
      });
    } else {
      const newTask = {
        id: createRecordId("task"),
        goalId: effectiveSelectedGoalId,
        ...cleaned,
      };
      setRoadmapTasks((prev) => [...prev, newTask]);
      setRoadmapMessage({
        type: "success",
        text: `Added task "${cleaned.title}" to the roadmap.`,
      });
    }

    setTaskFormData(INITIAL_TASK_FORM);
    setEditingTaskId(null);
    setTaskErrors({});
  }

  function handleStartEditTask(task) {
    setTaskFormData({
      title: task.title,
      description: task.description || "",
      category: task.category,
      estimatedDuration: task.estimatedDuration,
      status: task.status,
      progress: task.progress,
    });
    setEditingTaskId(task.id);
    setTaskErrors({});
    setPendingDeleteTaskId(null);
    setRoadmapMessage(null);
  }

  function handleCancelEditTask() {
    setTaskFormData(INITIAL_TASK_FORM);
    setEditingTaskId(null);
    setTaskErrors({});
    setRoadmapMessage(null);
  }

  function handleToggleTaskComplete(taskId) {
    let toggledTitle = "";
    let markedDone = false;

    setRoadmapTasks((prev) =>
      prev.map((task) => {
        if (task.id !== taskId) {
          return task;
        }
        toggledTitle = task.title;
        if (task.status === "Completed") {
          markedDone = false;
          return {
            ...task,
            status: "In Progress",
            progress: 50,
          };
        }
        markedDone = true;
        return {
          ...task,
          status: "Completed",
          progress: 100,
        };
      })
    );

    if (toggledTitle) {
      setRoadmapMessage({
        type: "success",
        text: markedDone
          ? `Marked "${toggledTitle}" as completed.`
          : `Reopened "${toggledTitle}" as in progress.`,
      });
    }
  }

  function handleRequestDeleteTask(taskId) {
    setPendingDeleteTaskId(taskId);
    setRoadmapMessage(null);
  }

  function handleConfirmDeleteTask(taskId) {
    const targetTask = roadmapTasks.find((task) => task.id === taskId);
    setRoadmapTasks((prev) => prev.filter((task) => task.id !== taskId));
    setPendingDeleteTaskId(null);

    if (editingTaskId === taskId) {
      setTaskFormData(INITIAL_TASK_FORM);
      setEditingTaskId(null);
      setTaskErrors({});
    }

    setRoadmapMessage({
      type: "success",
      text: targetTask
        ? `Removed "${targetTask.title}" from the roadmap.`
        : "Roadmap task removed.",
    });
  }

  function handleCancelDeleteTask() {
    setPendingDeleteTaskId(null);
  }

  return (
    <>
      <WelcomeBanner
        eyebrow="DIRECTION & MILESTONES"
        title="Career Goals & Roadmap"
        description="Define your target roles, track goal priorities, and break each goal into an actionable milestone timeline."
      />

      <StatsCards title="Goal Summary" stats={summaryStats} />

      {goalMessage && (
        <div
          className={`status-banner ${
            goalMessage.type === "success" ? "status-success" : "status-error"
          }`}
          role="status"
          aria-live="polite"
        >
          {goalMessage.text}
        </div>
      )}

      <GoalForm
        formData={goalFormData}
        errors={goalErrors}
        isEditing={Boolean(editingGoalId)}
        onChange={handleGoalFormChange}
        onSubmit={handleSubmitGoal}
        onCancelEdit={handleCancelEditGoal}
      />

      <GoalControls
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        priorityFilter={priorityFilter}
        totalCount={goals.length}
        filteredCount={filteredGoals.length}
        onSearchChange={setSearchQuery}
        onStatusFilterChange={setStatusFilter}
        onPriorityFilterChange={setPriorityFilter}
        onClearFilters={handleClearGoalFilters}
      />

      {goals.length === 0 ? (
        <section className="empty-state-card">
          <h3>No career goals added yet</h3>
          <p>
            Add your first target job role above, or load an example goal with a
            sample roadmap to explore the layout.
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleLoadDemoData}
          >
            Load Example Goal & Roadmap
          </button>
        </section>
      ) : filteredGoals.length === 0 ? (
        <section className="empty-state-card">
          <h3>No matching career goals found</h3>
          <p>
            Try adjusting your search query, status filter, or priority filter.
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleClearGoalFilters}
          >
            Reset Search & Filters
          </button>
        </section>
      ) : (
        <section className="skills-grid" aria-label="Career goals list">
          {filteredGoals.map((goal) => {
            const goalTasks = roadmapTasks.filter(
              (task) => task.goalId === goal.id
            );
            const goalProgress = calculateRoadmapProgress(goalTasks);

            return (
              <GoalCard
                key={goal.id}
                goal={goal}
                roadmapProgress={goalProgress}
                isSelected={goal.id === effectiveSelectedGoalId}
                isEditingThis={editingGoalId === goal.id}
                isConfirmingDelete={pendingDeleteGoalId === goal.id}
                onSelectGoal={handleSelectGoal}
                onEdit={handleStartEditGoal}
                onRequestDelete={handleRequestDeleteGoal}
                onConfirmDelete={handleConfirmDeleteGoal}
                onCancelDelete={handleCancelDeleteGoal}
              />
            );
          })}
        </section>
      )}

      <RoadmapSection
        goals={goals}
        selectedGoal={selectedGoal}
        tasks={selectedGoalTasks}
        roadmapProgress={selectedGoalProgress}
        taskFormData={taskFormData}
        taskErrors={taskErrors}
        editingTaskId={editingTaskId}
        pendingDeleteTaskId={pendingDeleteTaskId}
        roadmapMessage={roadmapMessage}
        onSelectGoal={handleSelectGoal}
        onTaskFormChange={handleTaskFormChange}
        onSubmitTask={handleSubmitTask}
        onCancelEditTask={handleCancelEditTask}
        onStartEditTask={handleStartEditTask}
        onToggleTaskComplete={handleToggleTaskComplete}
        onRequestDeleteTask={handleRequestDeleteTask}
        onConfirmDeleteTask={handleConfirmDeleteTask}
        onCancelDeleteTask={handleCancelDeleteTask}
      />
    </>
  );
}

export default CareerGoals;
