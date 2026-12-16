function getProficiencyClass(proficiency) {
  if (proficiency === "Advanced") {
    return "proficiency-advanced";
  }
  if (proficiency === "Intermediate") {
    return "proficiency-intermediate";
  }
  return "proficiency-beginner";
}

function SkillCard({
  skill,
  isEditingThis,
  isConfirmingDelete,
  isDeleting = false,
  onEdit,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
}) {
  return (
    <article
      className={`skill-card ${isEditingThis ? "skill-card-editing" : ""}`}
    >
      <div className="skill-card-header">
        <div>
          <h3>{skill.name}</h3>
          <div className="skill-badges">
            <span className="category-badge">{skill.category}</span>
            <span
              className={`proficiency-badge ${getProficiencyClass(
                skill.proficiency
              )}`}
            >
              {skill.proficiency}
            </span>
          </div>
        </div>
      </div>

      <p className="skill-description">
        {skill.description || "No description added yet."}
      </p>

      {isConfirmingDelete ? (
        <div className="delete-confirm-box" role="alert">
          <span>Delete "{skill.name}"?</span>
          <div className="delete-confirm-actions">
            <button
              type="button"
              className="btn-danger"
              onClick={() => onConfirmDelete(skill.id)}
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
            className="btn-secondary btn-sm"
            onClick={() => onEdit(skill)}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn-danger-soft btn-sm"
            onClick={() => onRequestDelete(skill.id)}
          >
            Delete
          </button>
        </div>
      )}
    </article>
  );
}

export default SkillCard;
