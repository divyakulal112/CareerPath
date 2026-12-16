import {
  TASK_CATEGORIES,
  TASK_STATUSES,
} from "../../utils/careerGoalsStorage";

function RoadmapTaskForm({
  goalTitle,
  formData,
  errors,
  isEditing,
  isSaving = false,
  onChange,
  onSubmit,
  onCancelEdit,
}) {
  return (
    <div className="roadmap-form-box">
      <div className="roadmap-form-heading">
        <h3>{isEditing ? "Edit Roadmap Task" : `Add Task to "${goalTitle}"`}</h3>
        <p>Break this career goal into actionable milestones with realistic durations.</p>
      </div>

      <form className="profile-form" onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field form-field-full">
            <label htmlFor="taskTitle">
              Task Title <span className="required-mark">*</span>
            </label>
            <input
              id="taskTitle"
              name="title"
              type="text"
              placeholder="e.g., Build portfolio project with React Router"
              value={formData.title}
              onChange={onChange}
              aria-invalid={Boolean(errors.title)}
              className={errors.title ? "input-error" : ""}
            />
            {errors.title && (
              <span className="field-error" role="alert">
                {errors.title}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="taskCategory">
              Category <span className="required-mark">*</span>
            </label>
            <select
              id="taskCategory"
              name="category"
              value={formData.category}
              onChange={onChange}
              aria-invalid={Boolean(errors.category)}
              className={errors.category ? "input-error" : ""}
            >
              {TASK_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            {errors.category && (
              <span className="field-error" role="alert">
                {errors.category}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="taskDuration">
              Estimated Duration <span className="required-mark">*</span>
            </label>
            <input
              id="taskDuration"
              name="estimatedDuration"
              type="text"
              placeholder="e.g., 2 weeks, 10 hours"
              value={formData.estimatedDuration}
              onChange={onChange}
              aria-invalid={Boolean(errors.estimatedDuration)}
              className={errors.estimatedDuration ? "input-error" : ""}
            />
            {errors.estimatedDuration && (
              <span className="field-error" role="alert">
                {errors.estimatedDuration}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="taskStatus">
              Status <span className="required-mark">*</span>
            </label>
            <select
              id="taskStatus"
              name="status"
              value={formData.status}
              onChange={onChange}
              aria-invalid={Boolean(errors.status)}
              className={errors.status ? "input-error" : ""}
            >
              {TASK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
            {errors.status && (
              <span className="field-error" role="alert">
                {errors.status}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="taskProgress">
              Completion Progress ({formData.progress}%)
            </label>
            <input
              id="taskProgress"
              name="progress"
              type="range"
              min={0}
              max={formData.status === "In Progress" ? 99 : 100}
              value={formData.progress}
              onChange={onChange}
              disabled={formData.status !== "In Progress"}
              className="range-input"
            />
            <small className="field-hint">
              {formData.status === "In Progress"
                ? "Adjust progress between 0% and 99% while in progress."
                : formData.status === "Completed"
                ? "Automatically set to 100% when completed."
                : "Set status to In Progress to track partial completion."}
            </small>
            {errors.progress && (
              <span className="field-error" role="alert">
                {errors.progress}
              </span>
            )}
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="taskDescription">Description (Optional)</label>
            <textarea
              id="taskDescription"
              name="description"
              rows={2}
              maxLength={300}
              placeholder="Outline key steps, resources, or deliverables for this milestone."
              value={formData.description}
              onChange={onChange}
              aria-invalid={Boolean(errors.description)}
              className={errors.description ? "input-error" : ""}
            />
            <small className="field-hint">
              {formData.description.length}/300 characters
            </small>
            {errors.description && (
              <span className="field-error" role="alert">
                {errors.description}
              </span>
            )}
          </div>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn-primary" disabled={isSaving}>
            {isSaving
              ? isEditing
                ? "Updating Task..."
                : "Adding Task..."
              : isEditing
              ? "Update Task"
              : "Add Roadmap Task"}
          </button>
          {isEditing && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onCancelEdit}
              disabled={isSaving}
            >
              Cancel Edit
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

export default RoadmapTaskForm;
