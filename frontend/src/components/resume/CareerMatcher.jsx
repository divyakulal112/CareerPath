import { useState } from "react";
import {
  CheckCircle2,
  Compass,
  Info,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import { TARGET_ROLES } from "../../utils/resumeHelpers";

function CareerMatcher({
  builderSkills,
  analyzedSkills,
  matchResult,
  matching,
  onRunMatch,
}) {
  const [targetRole, setTargetRole] = useState(TARGET_ROLES[2]);
  const [skillSource, setSkillSource] = useState(
    analyzedSkills.length > 0 ? "analyzed" : "builder"
  );

  const combinedSkills = Array.from(
    new Set([...builderSkills, ...analyzedSkills])
  );
  const activeSkills =
    skillSource === "analyzed"
      ? analyzedSkills
      : skillSource === "combined"
      ? combinedSkills
      : builderSkills;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!targetRole.trim() || activeSkills.length === 0) return;
    await onRunMatch(activeSkills, targetRole.trim());
  }

  return (
    <section className="rm-card rm-matcher-card">
      <div className="rm-card-header">
        <div className="rm-card-title-group">
          <span className="rm-icon-badge rm-icon-lavender">
            <Compass size={18} />
          </span>
          <div>
            <h2>Role Skill Comparison</h2>
            <p>
              Compare your resume skills against baseline requirements for a
              target role to spot matched and missing skills.
            </p>
          </div>
        </div>
      </div>

      <form className="rm-matcher-form" onSubmit={handleSubmit}>
        <div className="rm-form-grid">
          <div className="rm-field">
            <label htmlFor="match-role-select">Target Career Role</label>
            <select
              id="match-role-select"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
            >
              {TARGET_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>

          <div className="rm-field">
            <label htmlFor="match-source-select">Skill Source</label>
            <select
              id="match-source-select"
              value={skillSource}
              onChange={(e) => setSkillSource(e.target.value)}
            >
              <option value="builder">
                Resume Builder Skills ({builderSkills.length})
              </option>
              <option value="analyzed">
                Analyzed PDF Skills ({analyzedSkills.length})
              </option>
              <option value="combined">
                Combined Skills ({combinedSkills.length})
              </option>
            </select>
          </div>
        </div>

        <div className="rm-matcher-actions">
          <span className="rm-muted-note">
            {activeSkills.length > 0
              ? `Ready to compare ${activeSkills.length} listed skill(s).`
              : "Add skills in Resume Builder or analyze a PDF to run comparison."}
          </span>
          <button
            type="submit"
            className="rm-btn rm-btn-primary"
            disabled={matching || activeSkills.length === 0}
          >
            {matching ? (
              <>
                <Loader2 size={15} className="rm-spin" />
                Comparing...
              </>
            ) : (
              <>
                <Sparkles size={15} />
                Compare Skills
              </>
            )}
          </button>
        </div>
      </form>

      {matchResult && (
        <div className="rm-match-results">
          <div className="rm-match-summary">
            <div>
              <h3>{matchResult.target_role} Skill Coverage</h3>
              <p className="rm-disclaimer">
                <Info size={14} />
                {matchResult.disclaimer}
              </p>
            </div>
            <div className="rm-coverage-pill">
              <strong>{matchResult.coverage_percentage}%</strong>
              <span>
                {matchResult.matched_skills.length}/
                {matchResult.expected_skill_count} baseline skills
              </span>
            </div>
          </div>

          <div
            className="rm-progress-track"
            role="progressbar"
            aria-label="Role skill coverage"
            aria-valuenow={matchResult.coverage_percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="rm-progress-fill"
              style={{ width: `${matchResult.coverage_percentage}%` }}
            />
          </div>

          <div className="rm-match-columns">
            <div className="rm-match-box is-matched">
              <h4>
                <CheckCircle2 size={15} />
                Matched Skills ({matchResult.matched_skills.length})
              </h4>
              {matchResult.matched_skills.length > 0 ? (
                <div className="rm-chip-list">
                  {matchResult.matched_skills.map((skill) => (
                    <span key={skill} className="rm-chip rm-chip-success">
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="rm-muted-note">No baseline skills matched yet.</p>
              )}
            </div>

            <div className="rm-match-box is-missing">
              <h4>
                <XCircle size={15} />
                Missing Skills ({matchResult.missing_skills.length})
              </h4>
              {matchResult.missing_skills.length > 0 ? (
                <div className="rm-chip-list">
                  {matchResult.missing_skills.map((skill) => (
                    <span key={skill} className="rm-chip rm-chip-danger">
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="rm-good-note">
                  All baseline skills for this role are covered!
                </p>
              )}
            </div>
          </div>

          {matchResult.recommendations?.length > 0 && (
            <div className="rm-extracted-block">
              <h4>Explainable Next Steps</h4>
              <ul className="rm-callout-list is-lavender">
                {matchResult.recommendations.map((rec, idx) => (
                  <li key={`rec-${idx}`}>{rec}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default CareerMatcher;
