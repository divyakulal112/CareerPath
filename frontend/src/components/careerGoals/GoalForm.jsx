import { GOAL_PRIORITIES, GOAL_STATUSES } from "../../utils/careerGoalsStorage";

function GoalForm({
  formData,
  errors,
  isEditing,
  isSaving = false,
  onChange,
  onSubmit,
  onCancelEdit,
}) {
  return (
    <section className="profile-card goals-form-card">
      <div className="profile-card-header">
        <div>
          <h2>{isEditing ? "Edit Career Goal" : "Add a Career Goal"}</h2>
          <p>
            {isEditing
              ? "Update your target role, timeline, priority, or status."
              : "Define a target job role, preferred industry, and target completion date."}
          </p>
        </div>
      </div>

      <form className="profile-form" onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="goalTargetRole">
              Target Job Role <span className="required-mark">*</span>
            </label>
            <input
              id="goalTargetRole"
              name="targetRole"
              type="text"
              placeholder="e.g., Frontend Engineer, Data Analyst"
              value={formData.targetRole}
              onChange={onChange}
              aria-invalid={Boolean(errors.targetRole)}
              className={errors.targetRole ? "input-error" : ""}
            />
            {errors.targetRole && (
              <span className="field-error" role="alert">
                {errors.targetRole}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="goalIndustry">
              Preferred Industry <span className="required-mark">*</span>
            </label>
            <input
              id="goalIndustry"
              name="preferredIndustry"
              type="text"
              placeholder="e.g., SaaS, FinTech, HealthTech"
              value={formData.preferredIndustry}
              onChange={onChange}
              aria-invalid={Boolean(errors.preferredIndustry)}
              className={errors.preferredIndustry ? "input-error" : ""}
            />
            {errors.preferredIndustry && (
              <span className="field-error" role="alert">
                {errors.preferredIndustry}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="goalTargetDate">
              Target Date <span className="required-mark">*</span>
            </label>
            <input
              id="goalTargetDate"
              name="targetDate"
              type="date"
              value={formData.targetDate}
              onChange={onChange}
              aria-invalid={Boolean(errors.targetDate)}
              className={errors.targetDate ? "input-error" : ""}
            />
            {errors.targetDate && (
              <span className="field-error" role="alert">
                {errors.targetDate}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="goalPriority">
              Priority <span className="required-mark">*</span>
            </label>
            <select
              id="goalPriority"
              name="priority"
              value={formData.priority}
              onChange={onChange}
              aria-invalid={Boolean(errors.priority)}
              className={errors.priority ? "input-error" : ""}
            >
              {GOAL_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority}
                </option>
              ))}
            </select>
            {errors.priority && (
              <span className="field-error" role="alert">
                {errors.priority}
              </span>
            )}
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="goalStatus">
              Status <span className="required-mark">*</span>
            </label>
            <select
              id="goalStatus"
              name="status"
              value={formData.status}
              onChange={onChange}
              aria-invalid={Boolean(errors.status)}
              className={errors.status ? "input-error" : ""}
            >
              {GOAL_STATUSES.map((status) => (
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

          <div className="form-field form-field-full">
            <label htmlFor="goalDescription">
              Goal Description <span className="required-mark">*</span>
            </label>
            <textarea
              id="goalDescription"
              name="description"
              rows={3}
              maxLength={300}
              placeholder="Describe what achieving this career goal looks like and why it matters to you."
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
                ? "Updating Goal..."
                : "Adding Career Goal..."
              : isEditing
              ? "Update Goal"
              : "Add Career Goal"}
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
    </section>
  );
}

export default GoalForm;
