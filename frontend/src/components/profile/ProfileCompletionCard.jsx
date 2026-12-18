import { ProgressRing, SpotlightCard } from "../ui";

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
    <SpotlightCard as="section" className="completion-card">
      <div className="completion-ring-layout">
        <ProgressRing
          value={percentage}
          size={86}
          strokeWidth={7}
          tone={percentage === 100 ? "emerald" : "amber"}
          label="READY"
          ariaLabel={`Profile completion ${percentage} percent`}
        />
        <div className="completion-ring-body">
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
        </div>
      </div>
    </SpotlightCard>
  );
}

export default ProfileCompletionCard;
