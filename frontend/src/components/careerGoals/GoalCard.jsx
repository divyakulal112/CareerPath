function getPriorityClass(priority) {
  if (priority === "High") {
    return "priority-high";
  }
  if (priority === "Medium") {
    return "priority-medium";
  }
  return "priority-low";
}

function getStatusClass(status) {
  if (status === "Completed") {
    return "status-completed";
  }
  if (status === "In Progress") {
    return "status-in-progress";
  }
  return "status-not-started";
}

function GoalCard({
  goal,
  roadmapProgress,
  isSelected,
  isEditingThis,
  isConfirmingDelete,
  isDeleting = false,
  onSelectGoal,
  onEdit,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}) {
  return (
    <article
      className={`goal-card ${isSelected ? "goal-card-selected" : ""} ${
        isEditingThis ? "skill-card-editing" : ""
      }`.trim()}
    >
      <div className="goal-card-top">
        <div>
          <span className="goal-industry-label">{goal.preferredIndustry}</span>
          <h3>{goal.targetRole}</h3>
        </div>
        <div className="skill-badges">
          <span className={`priority-badge ${getPriorityClass(goal.priority)}`}>
            {goal.priority} Priority
          </span>
          <span className={`goal-status-badge ${getStatusClass(goal.status)}`}>
            {goal.status}
          </span>
        </div>
      </div>

      <p className="skill-description">{goal.description}</p>

      <div className="goal-meta-row">
        <span>Target Date: {goal.targetDate}</span>
        <span>
          Roadmap: {roadmapProgress.completedTasks}/{roadmapProgress.totalTasks}{" "}
          tasks ({roadmapProgress.percentage}%)
        </span>
      </div>

      <div
        className="progress-track progress-track-sm"
        role="progressbar"
        aria-label={`Roadmap progress for ${goal.targetRole}`}
        aria-valuenow={roadmapProgress.percentage}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="progress-fill"
          style={{ width: `${roadmapProgress.percentage}%` }}
        />
      </div>

      {isConfirmingDelete ? (
        <div className="delete-confirm-box" role="alert">
          <span>Delete goal & its roadmap tasks?</span>
          <div className="delete-confirm-actions">
            <button
              type="button"
              className="btn-danger"
              onClick={() => onConfirmDelete(goal.id)}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting..." : "Confirm Delete"}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={onCancelDelete}
              disabled={isDeleting}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="skill-card-actions">
          <button
            type="button"
            className={`btn-sm ${isSelected ? "btn-primary" : "btn-secondary"}`}
            onClick={() => onSelectGoal(goal.id)}
          >
            {isSelected ? "Viewing Roadmap" : "View Roadmap"}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => onEdit(goal)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn-danger-soft btn-sm"
            onClick={() => onRequestDelete(goal.id)}
          >
            Delete
          </button>
        </div>
      )}
    </article>
  );
}

export default GoalCard;
