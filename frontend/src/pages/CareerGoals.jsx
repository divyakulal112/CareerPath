import { useEffect, useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import GoalForm from "../components/careerGoals/GoalForm";
import GoalControls from "../components/careerGoals/GoalControls";
import GoalCard from "../components/careerGoals/GoalCard";
import RoadmapSection from "../components/careerGoals/RoadmapSection";
import { useAuth } from "../context/AuthContext";
import {
  createGoal,
  createRoadmapTask,
  deleteGoal,
  deleteRoadmapTask,
  getMyGoals,
  getMyRoadmapTasks,
  updateGoal,
  updateRoadmapTask,
} from "../services/api";
import {
  INITIAL_GOAL_FORM,
  INITIAL_TASK_FORM,
  calculateRoadmapProgress,
  createDemoGoalAndRoadmap,
  getGoalSummaryStats,
  mapApiGoalToUi,
  mapApiTaskToUi,
  mapFormToGoalPayload,
  mapFormToTaskPayload,
  normalizeTaskProgress,
  sanitizeGoalData,
  sanitizeTaskData,
  validateGoal,
  validateRoadmapTask,
} from "../utils/careerGoalsStorage";

function CareerGoals() {
  const auth = useAuth();
  const accessToken = auth?.session?.access_token ?? null;

  const [goals, setGoals] = useState([]);
  const [roadmapTasks, setRoadmapTasks] = useState([]);
  const [selectedGoalId, setSelectedGoalId] = useState(null);

  const [isLoading, setIsLoading] = useState(() => Boolean(accessToken));
  const [loadError, setLoadError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  const [goalFormData, setGoalFormData] = useState(INITIAL_GOAL_FORM);
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [goalErrors, setGoalErrors] = useState({});
  const [goalMessage, setGoalMessage] = useState(null);
  const [pendingDeleteGoalId, setPendingDeleteGoalId] = useState(null);
  const [isSavingGoal, setIsSavingGoal] = useState(false);
  const [deletingGoalId, setDeletingGoalId] = useState(null);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");

  const [taskFormData, setTaskFormData] = useState(INITIAL_TASK_FORM);
  const [editingTaskId, setEditingTaskId] = useState(null);
  const [taskErrors, setTaskErrors] = useState({});
  const [roadmapMessage, setRoadmapMessage] = useState(null);
  const [pendingDeleteTaskId, setPendingDeleteTaskId] = useState(null);
  const [isSavingTask, setIsSavingTask] = useState(false);
  const [deletingTaskId, setDeletingTaskId] = useState(null);
  const [togglingTaskId, setTogglingTaskId] = useState(null);

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();

    async function fetchGoalsAndRoadmap() {
      try {
        const [remoteGoals, remoteTasks] = await Promise.all([
          getMyGoals(accessToken, { signal: controller.signal }),
          getMyRoadmapTasks(accessToken, { signal: controller.signal }),
        ]);

        if (controller.signal.aborted) {
          return;
        }

        setGoals(remoteGoals.map(mapApiGoalToUi));
        setRoadmapTasks(remoteTasks.map(mapApiTaskToUi));
        setLoadError(null);
        setIsLoading(false);
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setLoadError(
          err?.message ||
            "Unable to load your career goals and roadmap from the backend."
        );
        setIsLoading(false);
      }
    }

    fetchGoalsAndRoadmap();

    return () => {
      controller.abort();
    };
  }, [accessToken, reloadCount]);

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

  async function handleSubmitGoal(event) {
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

    if (!accessToken) {
      setGoalMessage({
        type: "error",
        text: "Your session has expired. Please log in again to save goals.",
      });
      return;
    }

    setIsSavingGoal(true);
    setGoalMessage(null);

    try {
      const apiPayload = mapFormToGoalPayload(cleaned);

      if (editingGoalId) {
        const updatedRecord = await updateGoal(
          editingGoalId,
          apiPayload,
          accessToken
        );
        const mapped = mapApiGoalToUi(updatedRecord);
        setGoals((prev) =>
          prev.map((goal) => (goal.id === editingGoalId ? mapped : goal))
        );
        setGoalMessage({
          type: "success",
          text: `Updated career goal "${mapped.targetRole}" in Supabase.`,
        });
      } else {
        const createdRecord = await createGoal(apiPayload, accessToken);
        const mapped = mapApiGoalToUi(createdRecord);
        setGoals((prev) => [mapped, ...prev]);
        setSelectedGoalId(mapped.id);
        setGoalMessage({
          type: "success",
          text: `Added career goal "${mapped.targetRole}" to Supabase.`,
        });
      }

      setGoalFormData(INITIAL_GOAL_FORM);
      setEditingGoalId(null);
      setGoalErrors({});
    } catch (err) {
      setGoalMessage({
        type: "error",
        text: err?.message || "Failed to save career goal. Please try again.",
      });
    } finally {
      setIsSavingGoal(false);
    }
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

  async function handleConfirmDeleteGoal(goalId) {
    if (!accessToken) {
      setGoalMessage({
        type: "error",
        text: "Your session has expired. Please log in again to delete goals.",
      });
      return;
    }

    const targetGoal = goals.find((goal) => goal.id === goalId);
    setDeletingGoalId(goalId);
    setGoalMessage(null);

    try {
      await deleteGoal(goalId, accessToken);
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
    } catch (err) {
      setGoalMessage({
        type: "error",
        text: err?.message || "Failed to delete career goal.",
      });
    } finally {
      setDeletingGoalId(null);
    }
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

  async function handleLoadDemoData() {
    if (!accessToken) {
      setGoalMessage({
        type: "error",
        text: "Your session has expired. Please log in again.",
      });
      return;
    }

    setIsLoadingDemo(true);
    setGoalMessage(null);

    try {
      const { demoGoal, demoTasks } = createDemoGoalAndRoadmap();
      const createdGoalRecord = await createGoal(
        mapFormToGoalPayload(demoGoal),
        accessToken
      );
      const mappedGoal = mapApiGoalToUi(createdGoalRecord);

      const createdTaskRecords = [];
      for (const task of demoTasks) {
        const savedTask = await createRoadmapTask(
          mapFormToTaskPayload(task, mappedGoal.id),
          accessToken
        );
        createdTaskRecords.push(mapApiTaskToUi(savedTask));
      }

      setGoals([mappedGoal]);
      setRoadmapTasks(createdTaskRecords);
      setSelectedGoalId(mappedGoal.id);
      setGoalMessage({
        type: "success",
        text: "Saved example career goal and roadmap tasks to Supabase.",
      });
    } catch (err) {
      setGoalMessage({
        type: "error",
        text:
          err?.message ||
          "Could not save example goal. Make sure your Student Profile is created first.",
      });
    } finally {
      setIsLoadingDemo(false);
    }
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

  async function handleSubmitTask(event) {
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

    if (!accessToken) {
      setRoadmapMessage({
        type: "error",
        text: "Your session has expired. Please log in again to save tasks.",
      });
      return;
    }

    setIsSavingTask(true);
    setRoadmapMessage(null);

    try {
      if (editingTaskId) {
        const updatedRecord = await updateRoadmapTask(
          editingTaskId,
          mapFormToTaskPayload(cleaned),
          accessToken
        );
        const mapped = mapApiTaskToUi(updatedRecord);
        setRoadmapTasks((prev) =>
          prev.map((task) => (task.id === editingTaskId ? mapped : task))
        );
        setRoadmapMessage({
          type: "success",
          text: `Updated task "${mapped.title}" in Supabase.`,
        });
      } else {
        const createdRecord = await createRoadmapTask(
          mapFormToTaskPayload(cleaned, effectiveSelectedGoalId),
          accessToken
        );
        const mapped = mapApiTaskToUi(createdRecord);
        setRoadmapTasks((prev) => [...prev, mapped]);
        setRoadmapMessage({
          type: "success",
          text: `Added task "${mapped.title}" to your roadmap.`,
        });
      }

      setTaskFormData(INITIAL_TASK_FORM);
      setEditingTaskId(null);
      setTaskErrors({});
    } catch (err) {
      setRoadmapMessage({
        type: "error",
        text: err?.message || "Failed to save roadmap task. Please try again.",
      });
    } finally {
      setIsSavingTask(false);
    }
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

  async function handleToggleTaskComplete(taskId) {
    if (!accessToken) {
      setRoadmapMessage({
        type: "error",
        text: "Your session has expired. Please log in again.",
      });
      return;
    }

    const currentTask = roadmapTasks.find((task) => task.id === taskId);
    if (!currentTask) {
      return;
    }

    const nextStatus =
      currentTask.status === "Completed" ? "In Progress" : "Completed";

    setTogglingTaskId(taskId);
    setRoadmapMessage(null);

    try {
      const updatedRecord = await updateRoadmapTask(
        taskId,
        { status: nextStatus },
        accessToken
      );
      const mapped = mapApiTaskToUi(updatedRecord);

      setRoadmapTasks((prev) =>
        prev.map((task) => (task.id === taskId ? mapped : task))
      );

      setRoadmapMessage({
        type: "success",
        text:
          mapped.status === "Completed"
            ? `Marked "${mapped.title}" as completed.`
            : `Reopened "${mapped.title}" as in progress.`,
      });
    } catch (err) {
      setRoadmapMessage({
        type: "error",
        text: err?.message || "Failed to update task status.",
      });
    } finally {
      setTogglingTaskId(null);
    }
  }

  function handleRequestDeleteTask(taskId) {
    setPendingDeleteTaskId(taskId);
    setRoadmapMessage(null);
  }

  async function handleConfirmDeleteTask(taskId) {
    if (!accessToken) {
      setRoadmapMessage({
        type: "error",
        text: "Your session has expired. Please log in again.",
      });
      return;
    }

    const targetTask = roadmapTasks.find((task) => task.id === taskId);
    setDeletingTaskId(taskId);
    setRoadmapMessage(null);

    try {
      await deleteRoadmapTask(taskId, accessToken);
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
    } catch (err) {
      setRoadmapMessage({
        type: "error",
        text: err?.message || "Failed to delete roadmap task.",
      });
    } finally {
      setDeletingTaskId(null);
    }
  }

  function handleCancelDeleteTask() {
    setPendingDeleteTaskId(null);
  }

  function handleRetryLoad() {
    setIsLoading(true);
    setLoadError(null);
    setReloadCount((prev) => prev + 1);
  }

  return (
    <>
      <WelcomeBanner
        eyebrow="DIRECTION & MILESTONES"
        title="Career Goals & Roadmap"
        description="Define your target roles, track goal priorities, and break each goal into an actionable milestone timeline synced with Supabase."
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
        isSaving={isSavingGoal}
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

      {isLoading ? (
        <section className="profile-card">
          <div className="backend-loading" role="status">
            <span className="loading-dot" aria-hidden="true" />
            <span>Loading your career goals and roadmap...</span>
          </div>
        </section>
      ) : loadError ? (
        <section className="profile-card">
          <div className="status-banner status-error" role="alert">
            {loadError}
          </div>
          <div className="form-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={handleRetryLoad}
            >
              Retry Loading
            </button>
          </div>
        </section>
      ) : goals.length === 0 ? (
        <section className="empty-state-card">
          <h3>No career goals added yet</h3>
          <p>
            Add your first target job role above, or load an example goal with a
            sample roadmap to get started.
          </p>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleLoadDemoData}
            disabled={isLoadingDemo}
          >
            {isLoadingDemo
              ? "Saving Example Goal..."
              : "Load Example Goal & Roadmap"}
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
                isDeleting={deletingGoalId === goal.id}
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
        isSavingTask={isSavingTask}
        deletingTaskId={deletingTaskId}
        togglingTaskId={togglingTaskId}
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
