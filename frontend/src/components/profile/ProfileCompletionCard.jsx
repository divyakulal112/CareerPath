function ProfileCompletionCard({
  completedFields,
  totalFields,
  percentage,
  hasSavedProfile,
}) {
  const statusText =
    percentage === 100
      ? hasSavedProfile
        ? "All profile fields completed and saved."
        : "All profile fields filled. Click Save Profile to save."
      : `${completedFields} of ${totalFields} fields completed`;

  return (
    <section className="completion-card">
      <div className="completion-header">
        <div>
          <p className="eyebrow">PROFILE READINESS</p>
          <h2>Profile Completion</h2>
        </div>
        <span className="completion-badge">{percentage}%</span>
      </div>

      <div
        className="progress-track"
        role="progressbar"
        aria-label="Profile completion"
        aria-valuenow={percentage}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="progress-fill"
          style={{ width: `${percentage}%` }}
        />
      </div>

      <div className="completion-meta">
        <span>{statusText}</span>
        <small>Synced with your CareerMind account via FastAPI & Supabase.</small>
      </div>
    </section>
  );
}

export default ProfileCompletionCard;
