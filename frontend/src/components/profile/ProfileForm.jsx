import { EDUCATION_LEVELS } from "../../utils/profileStorage";

function ProfileForm({
  formData,
  errors,
  hasSavedProfile,
  isSaving = false,
  onChange,
  onSubmit,
  onCancel,
}) {
  return (
    <section className="profile-card">
      <div className="profile-card-header">
        <div>
          <h2>{hasSavedProfile ? "Edit Student Profile" : "Build Your Student Profile"}</h2>
          <p>
            Share your academic background and career direction. Required fields are marked with *.
          </p>
        </div>
      </div>

      <form className="profile-form" onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="educationLevel">
              Education Level <span className="required-mark">*</span>
            </label>
            <select
              id="educationLevel"
              name="educationLevel"
              value={formData.educationLevel}
              onChange={onChange}
              aria-invalid={Boolean(errors.educationLevel)}
              className={errors.educationLevel ? "input-error" : ""}
            >
              <option value="">Select education level</option>
              {EDUCATION_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
            {errors.educationLevel && (
              <span className="field-error" role="alert">
                {errors.educationLevel}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="courseName">
              Course Name <span className="required-mark">*</span>
            </label>
            <input
              id="courseName"
              name="courseName"
              type="text"
              placeholder="e.g., B.Tech, B.Sc, MBA"
              value={formData.courseName}
              onChange={onChange}
              aria-invalid={Boolean(errors.courseName)}
              className={errors.courseName ? "input-error" : ""}
            />
            {errors.courseName && (
              <span className="field-error" role="alert">
                {errors.courseName}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="specialization">
              Specialization <span className="required-mark">*</span>
            </label>
            <input
              id="specialization"
              name="specialization"
              type="text"
              placeholder="e.g., Computer Science, Finance"
              value={formData.specialization}
              onChange={onChange}
              aria-invalid={Boolean(errors.specialization)}
              className={errors.specialization ? "input-error" : ""}
            />
            {errors.specialization && (
              <span className="field-error" role="alert">
                {errors.specialization}
              </span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="graduationYear">
              Graduation Year <span className="required-mark">*</span>
            </label>
            <input
              id="graduationYear"
              name="graduationYear"
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="e.g., 2027"
              value={formData.graduationYear}
              onChange={onChange}
              aria-invalid={Boolean(errors.graduationYear)}
              className={errors.graduationYear ? "input-error" : ""}
            />
            {errors.graduationYear && (
              <span className="field-error" role="alert">
                {errors.graduationYear}
              </span>
            )}
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="targetCareerRole">
              Target Career Role <span className="required-mark">*</span>
            </label>
            <input
              id="targetCareerRole"
              name="targetCareerRole"
              type="text"
              placeholder="e.g., Frontend Engineer, Data Analyst, Product Manager"
              value={formData.targetCareerRole}
              onChange={onChange}
              aria-invalid={Boolean(errors.targetCareerRole)}
              className={errors.targetCareerRole ? "input-error" : ""}
            />
            {errors.targetCareerRole && (
              <span className="field-error" role="alert">
                {errors.targetCareerRole}
              </span>
            )}
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="technicalSkills">
              Technical Skills <span className="required-mark">*</span>
            </label>
            <input
              id="technicalSkills"
              name="technicalSkills"
              type="text"
              placeholder="e.g., JavaScript, React, Python, SQL"
              value={formData.technicalSkills}
              onChange={onChange}
              aria-invalid={Boolean(errors.technicalSkills)}
              className={errors.technicalSkills ? "input-error" : ""}
            />
            <small className="field-hint">Separate multiple skills with commas.</small>
            {errors.technicalSkills && (
              <span className="field-error" role="alert">
                {errors.technicalSkills}
              </span>
            )}
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="areasOfInterest">
              Areas of Interest <span className="required-mark">*</span>
            </label>
            <input
              id="areasOfInterest"
              name="areasOfInterest"
              type="text"
              placeholder="e.g., Web Development, Applied AI, UI Engineering"
              value={formData.areasOfInterest}
              onChange={onChange}
              aria-invalid={Boolean(errors.areasOfInterest)}
              className={errors.areasOfInterest ? "input-error" : ""}
            />
            <small className="field-hint">Separate multiple areas with commas.</small>
            {errors.areasOfInterest && (
              <span className="field-error" role="alert">
                {errors.areasOfInterest}
              </span>
            )}
          </div>
        </div>

        <div className="form-actions">
          <button type="submit" className="btn-primary" disabled={isSaving}>
            {isSaving ? "Saving Profile..." : "Save Profile"}
          </button>
          {hasSavedProfile && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onCancel}
              disabled={isSaving}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

export default ProfileForm;
