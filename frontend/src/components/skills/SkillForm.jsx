import {
  PROFICIENCY_LEVELS,
  SKILL_CATEGORIES,
} from "../../utils/skillsStorage";

function SkillForm({
  formData,
  errors,
  isEditing,
  isSaving = false,
  onChange,
  onSubmit,
  onCancelEdit,
}) {
  return (
    <section className="profile-card skills-form-card">
      <div className="profile-card-header">
        <div>
          <h2>{isEditing ? "Edit Skill" : "Add a New Skill"}</h2>
          <p>
            {isEditing
              ? "Update the selected skill details and save your changes."
              : "Record your technical, interpersonal, and tool-based strengths."}
          </p>
        </div>
      </div>

      <form className="profile-form" onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field form-field-full">
            <label htmlFor="skillName">
              Skill Name <span className="required-mark">*</span>
            </label>
            <input
              id="skillName"
              name="name"
              type="text"
              placeholder="e.g., React, Communication, Docker"
              value={formData.name}
              onChange={onChange}
              aria-invalid={Boolean(errors.name)}
              className={errors.name ? "input-error" : ""}
            />
            {errors.name && (
              <span className="field-error" role="alert">
                {errors.name}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="skillCategory">
              Category <span className="required-mark">*</span>
            </label>
            <select
              id="skillCategory"
              name="category"
              value={formData.category}
              onChange={onChange}
              aria-invalid={Boolean(errors.category)}
              className={errors.category ? "input-error" : ""}
            >
              {SKILL_CATEGORIES.map((category) => (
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
            <label htmlFor="skillProficiency">
              Proficiency <span className="required-mark">*</span>
            </label>
            <select
              id="skillProficiency"
              name="proficiency"
              value={formData.proficiency}
              onChange={onChange}
              aria-invalid={Boolean(errors.proficiency)}
              className={errors.proficiency ? "input-error" : ""}
            >
              {PROFICIENCY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
            {errors.proficiency && (
              <span className="field-error" role="alert">
                {errors.proficiency}
              </span>
            )}
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="skillDescription">Description (Optional)</label>
            <textarea
              id="skillDescription"
              name="description"
              rows={3}
              maxLength={240}
              placeholder="Briefly note projects, coursework, or experience using this skill."
              value={formData.description}
              onChange={onChange}
              aria-invalid={Boolean(errors.description)}
              className={errors.description ? "input-error" : ""}
            />
            <small className="field-hint">
              {formData.description.length}/240 characters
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
                ? "Updating Skill..."
                : "Adding Skill..."
              : isEditing
              ? "Update Skill"
              : "Add Skill"}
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

export default SkillForm;
