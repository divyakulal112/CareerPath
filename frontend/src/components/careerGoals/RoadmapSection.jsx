import RoadmapTaskForm from "./RoadmapTaskForm";

function getTaskMarkerClass(status) {
  if (status === "Completed") {
    return "timeline-marker-completed";
  }
  if (status === "In Progress") {
    return "timeline-marker-progress";
  }
  return "timeline-marker-pending";
}

function getTaskStatusBadgeClass(status) {
  if (status === "Completed") {
    return "status-completed";
  }
  if (status === "In Progress") {
    return "status-in-progress";
  }
  return "status-not-started";
}

function RoadmapSection({
  goals,
  selectedGoal,
  tasks,
  roadmapProgress,
  taskFormData,
  taskErrors,
  editingTaskId,
  pendingDeleteTaskId,
  isSavingTask = false,
  deletingTaskId = null,
  togglingTaskId = null,
  roadmapMessage,
  onSelectGoal,
  onTaskFormChange,
  onSubmitTask,
  onCancelEditTask,
  onStartEditTask,
  onToggleTaskComplete,
  onRequestDeleteTask,
  onConfirmDeleteTask,
  onCancelDeleteTask,
}) {
  if (goals.length === 0 || !selectedGoal) {
    return (
      <section className="profile-card roadmap-section-card">
        <div className="profile-card-header">
          <div>
            <p className="eyebrow">CAREER ROADMAP</p>
            <h2>Actionable Milestone Timeline</h2>
            <p>
              Create or load a career goal above to start building its step-by-step
              roadmap.
            </p>
          </div>
        </div>

        <div className="empty-state-card">
          <h3>No roadmap available yet</h3>
          <p>
            Each career goal maintains its own roadmap of tasks, timelines, and
            completion progress.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="profile-card roadmap-section-card">
      <div className="roadmap-header-row">
        <div>
          <p className="eyebrow">CAREER ROADMAP</p>
          <h2>Roadmap for {selectedGoal.targetRole}</h2>
          <p>
            {selectedGoal.preferredIndustry} · Target Date: {selectedGoal.targetDate}
          </p>
        </div>

        <div className="roadmap-goal-selector">
          <label htmlFor="roadmapGoalSelect">Active Goal Roadmap</label>
          <select
            id="roadmapGoalSelect"
            value={selectedGoal.id}
            onChange={(event) => onSelectGoal(event.target.value)}
          >
            {goals.map((goal) => (
              <option key={goal.id} value={goal.id}>
                {goal.targetRole}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="roadmap-progress-panel">
        <div className="completion-header">
          <div>
            <h3>Overall Roadmap Progress</h3>
            <p className="roadmap-progress-subtext">
              {roadmapProgress.completedTasks} of {roadmapProgress.totalTasks}{" "}
              {roadmapProgress.totalTasks === 1 ? "task" : "tasks"} completed
            </p>
          </div>
          <span className="completion-badge">{roadmapProgress.percentage}%</span>
        </div>

        <div
          className="progress-track"
          role="progressbar"
          aria-label="Overall roadmap completion"
          aria-valuenow={roadmapProgress.percentage}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="progress-fill"
            style={{ width: `${roadmapProgress.percentage}%` }}
          />
        </div>
      </div>

      {roadmapMessage && (
        <div
          className={`status-banner ${
            roadmapMessage.type === "success" ? "status-success" : "status-error"
          }`}
          role="status"
          aria-live="polite"
        >
          {roadmapMessage.text}
        </div>
      )}

      <RoadmapTaskForm
        goalTitle={selectedGoal.targetRole}
        formData={taskFormData}
        errors={taskErrors}
        isEditing={Boolean(editingTaskId)}
        isSaving={isSavingTask}
        onChange={onTaskFormChange}
        onSubmit={onSubmitTask}
        onCancelEdit={onCancelEditTask}
      />

      {tasks.length === 0 ? (
        <div className="empty-state-card">
          <h3>No roadmap tasks for this goal yet</h3>
          <p>
            Add your first milestone above to start tracking your progress toward{" "}
            {selectedGoal.targetRole}.
          </p>
        </div>
      ) : (
        <div className="roadmap-timeline" aria-label="Career roadmap timeline">
          {tasks.map((task, index) => {
            const isCompleted = task.status === "Completed";
            const isConfirming = pendingDeleteTaskId === task.id;
            const isEditingThis = editingTaskId === task.id;

            return (
              <article
                className={`roadmap-timeline-item ${
                  isEditingThis ? "timeline-item-editing" : ""
                }`.trim()}
                key={task.id}
              >
                <div className="timeline-rail" aria-hidden="true">
                  <span
                    className={`timeline-marker ${getTaskMarkerClass(
                      task.status
                    )}`}
                  >
                    {isCompleted ? "✓" : index + 1}
                  </span>
                  {index < tasks.length - 1 && <span className="timeline-line" />}
                </div>

                <div className="timeline-card">
                  <div className="timeline-card-top">
                    <div>
                      <h3>{task.title}</h3>
                      <div className="skill-badges">
                        <span className="category-badge">{task.category}</span>
                        <span className="duration-badge">
                          Est. {task.estimatedDuration}
                        </span>
                        <span
                          className={`goal-status-badge ${getTaskStatusBadgeClass(
                            task.status
                          )}`}
                        >
                          {task.status}
                        </span>
                      </div>
                    </div>

                    <span className="task-progress-pill">{task.progress}%</span>
                  </div>

                  <p className="skill-description">
                    {task.description || "No task description provided."}
                  </p>

                  <div
                    className="progress-track progress-track-sm"
                    role="progressbar"
                    aria-label={`Completion progress for ${task.title}`}
                    aria-valuenow={task.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="progress-fill"
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>

                  {isConfirming ? (
                    <div className="delete-confirm-box" role="alert">
                      <span>Delete "{task.title}"?</span>
                      <div className="delete-confirm-actions">
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => onConfirmDeleteTask(task.id)}
                          disabled={deletingTaskId === task.id}
                        >
                          {deletingTaskId === task.id
                            ? "Deleting..."
                            : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={onCancelDeleteTask}
                          disabled={deletingTaskId === task.id}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="skill-card-actions">
                      <button
                        type="button"
                        className={`btn-sm ${
                          isCompleted ? "btn-secondary" : "btn-primary"
                        }`}
                        onClick={() => onToggleTaskComplete(task.id)}
                        disabled={togglingTaskId === task.id}
                      >
                        {togglingTaskId === task.id
                          ? "Updating..."
                          : isCompleted
                          ? "Reopen Task"
                          : "Mark Completed"}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => onStartEditTask(task)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn-danger-soft btn-sm"
                        onClick={() => onRequestDeleteTask(task.id)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default RoadmapSection;
