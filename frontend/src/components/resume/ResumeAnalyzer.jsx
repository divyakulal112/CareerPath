import { useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Eye,
  FileSearch,
  FolderGit2,
  Globe,
  Info,
  Lightbulb,
  Loader2,
  Mail,
  PenLine,
  Phone,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  User,
  XCircle,
} from "lucide-react";
import { formatShortDate } from "../../utils/resumeHelpers";
import CareerMatcher from "./CareerMatcher";

function GeminiAnalysisSection({
  gemini,
  analyzing,
  analysisStage,
  analysisElapsedSec,
  canRetryAnalysis,
  onRetryAnalysis,
}) {
  const status = gemini?.status || "unconfigured";
  const critique = gemini?.critique || null;
  const isInProgress = status === "queued" || status === "processing";

  const progressHeading =
    analysisStage === "queued" || status === "queued"
      ? "PDF extracted — queued for Google Gemini analysis"
      : "Google Gemini is analyzing your resume";
  const progressSubtext =
    analysisElapsedSec >= 20
      ? `Still reviewing project evidence, weak statements, and role fit (${analysisElapsedSec}s elapsed). Deterministic PyMuPDF structural checks are ready below.`
      : analysisElapsedSec > 0
      ? `Reviewing project evidence, weak statements, and role suitability (${analysisElapsedSec}s elapsed). Deterministic PyMuPDF structural checks are already available below.`
      : "Reviewing project evidence, weak statements, and role suitability. Deterministic PyMuPDF structural checks are already available below.";

  return (
    <section className="rm-card rm-gemini-section" aria-label="Gemini AI Career Analysis">
      <div className="rm-section-divider-head">
        <div className="rm-card-title-group">
          <span className="rm-icon-badge rm-icon-lavender">
            <Sparkles size={18} />
          </span>
          <div>
            <span className="rm-section-tag">SECTION B • CONTEXTUAL LLM INTELLIGENCE</span>
            <h2>Gemini AI Career Analysis</h2>
            <p>
              Contextual critique grounded strictly in your resume text and target role.
            </p>
          </div>
        </div>

        <span
          className={`rm-status-pill ${
            status === "succeeded"
              ? "is-ready"
              : isInProgress
              ? "is-loading"
              : status === "failed"
              ? "is-error"
              : "is-idle"
          }`}
        >
          {status === "succeeded"
            ? `Gemini Succeeded (${gemini.model || "gemini"})`
            : isInProgress
            ? analysisElapsedSec > 0
              ? `Analyzing (${analysisElapsedSec}s)...`
              : `Analyzing (${gemini.model || "gemini"})...`
            : status === "failed"
            ? "Gemini Analysis Failed"
            : "Gemini Not Configured"}
        </span>
      </div>

      {isInProgress ? (
        <div className="rm-gemini-fallback is-processing" role="status" aria-live="polite">
          <Loader2 size={20} className="rm-spin" />
          <div>
            <strong>{progressHeading}</strong>
            <p>{progressSubtext}</p>
          </div>
        </div>
      ) : status !== "succeeded" || !critique ? (
        <div className={`rm-gemini-fallback ${status === "failed" ? "is-failed" : ""}`}>
          {status === "failed" ? <XCircle size={18} /> : <ShieldAlert size={18} />}
          <div style={{ flex: 1 }}>
            <strong>
              {status !== "failed"
                ? "Google Gemini is not active for this analysis"
                : gemini?.error_code === "GEMINI_AUTH_ERROR"
                ? "Gemini API authentication failed (HTTP 401/403)"
                : gemini?.error_code === "GEMINI_MODEL_NOT_FOUND"
                ? `Configured Gemini model '${gemini?.model || "unknown"}' was not found (HTTP 404)`
                : gemini?.error_code === "GEMINI_INVALID_REQUEST"
                ? "Gemini rejected the analysis request (HTTP 400)"
                : gemini?.error_code === "GEMINI_QUOTA_EXHAUSTED"
                ? "Google Gemini quota exhausted (HTTP 429)"
                : gemini?.error_code === "GEMINI_RATE_LIMIT" ||
                  gemini?.error_code === "GEMINI_RATE_LIMIT_RPM" ||
                  gemini?.error_code === "GEMINI_RATE_LIMIT_TPM"
                ? "Google Gemini rate limit reached (HTTP 429)"
                : gemini?.error_code === "GEMINI_TIMEOUT"
                ? "Google Gemini timed out before completing the review"
                : gemini?.error_code === "GEMINI_SERVER_ERROR"
                ? "Google Gemini returned a temporary server error (HTTP 500)"
                : gemini?.error_code === "EMPTY_RESUME_TEXT"
                ? "No selectable text found in PDF for Gemini review"
                : "Google Gemini could not complete this analysis"}
            </strong>
            <p>
              {gemini?.error_message ||
                "Configure GEMINI_API_KEY and GEMINI_MODEL in your backend environment variables to enable contextual Gemini analysis."}
            </p>
            {status === "failed" && canRetryAnalysis && onRetryAnalysis && (
              <div style={{ marginTop: "10px" }}>
                <button
                  type="button"
                  className="rm-btn rm-btn-secondary rm-btn-sm"
                  onClick={onRetryAnalysis}
                  disabled={analyzing}
                >
                  <RefreshCw size={14} />
                  Retry Gemini Analysis
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rm-gemini-content">
          {/* Overall Quality & ATS/Education */}
          <div className="rm-gemini-summary-grid">
            <div className="rm-gemini-box">
              <h4>Overall Resume Quality &amp; Clarity</h4>
              <p>{critique.overall_summary}</p>
            </div>
            <div className="rm-gemini-box">
              <h4>ATS Readability &amp; Structure</h4>
              <p>{critique.ats_readability_feedback}</p>
            </div>
          </div>

          {critique.education_and_experience_feedback && (
            <div className="rm-gemini-box">
              <h4>Education &amp; Experience Review</h4>
              <p>{critique.education_and_experience_feedback}</p>
            </div>
          )}

          {/* Skills Demonstrated by Evidence */}
          {critique.skills_analysis && (
            <div className="rm-gemini-box">
              <h4>Skills Demonstrated by Evidence</h4>
              {critique.skills_analysis.evidence_summary && (
                <p>{critique.skills_analysis.evidence_summary}</p>
              )}
              <div className="rm-analyzer-grid rm-mt-sm">
                <div>
                  <span className="rm-sub-label">Technical Skills Evidenced</span>
                  <div className="rm-chip-list">
                    {(critique.skills_analysis.technical_skills_demonstrated || []).length > 0 ? (
                      critique.skills_analysis.technical_skills_demonstrated.map((skill) => (
                        <span key={skill} className="rm-chip rm-chip-lavender">
                          {skill}
                        </span>
                      ))
                    ) : (
                      <span className="rm-muted-note">None clearly evidenced.</span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="rm-sub-label">Soft Skills Evidenced</span>
                  <div className="rm-chip-list">
                    {(critique.skills_analysis.soft_skills_demonstrated || []).length > 0 ? (
                      critique.skills_analysis.soft_skills_demonstrated.map((skill) => (
                        <span key={skill} className="rm-chip rm-chip-success">
                          {skill}
                        </span>
                      ))
                    ) : (
                      <span className="rm-muted-note">None clearly evidenced.</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Project Assessments */}
          {critique.project_assessments?.length > 0 && (
            <div className="rm-gemini-subblock">
              <div className="rm-finding-title">
                <FolderGit2 size={15} className="rm-tone-lavender" />
                <h4>Project Relevance &amp; Execution Critique</h4>
              </div>
              <div className="rm-project-critique-grid">
                {critique.project_assessments.map((proj, idx) => (
                  <div className="rm-project-critique-card" key={`gp-${idx}`}>
                    <div className="rm-project-critique-head">
                      <strong>{proj.project_name || `Project ${idx + 1}`}</strong>
                      {proj.relevance && (
                        <span className="rm-count-badge">{proj.relevance}</span>
                      )}
                    </div>
                    <p>{proj.feedback}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Weak or Vague Statements + Truthful Rewrites */}
          {critique.weak_or_vague_statements?.length > 0 && (
            <div className="rm-gemini-subblock">
              <div className="rm-finding-title">
                <PenLine size={15} className="rm-tone-amber" />
                <h4>Weak or Vague Statements &amp; Truthful Rewrite Suggestions</h4>
              </div>
              <div className="rm-rewrite-stack">
                {critique.weak_or_vague_statements.map((item, idx) => (
                  <div className="rm-rewrite-card" key={`weak-${idx}`}>
                    <div className="rm-rewrite-quote">
                      <span className="rm-sub-label">Identified Resume Line</span>
                      <blockquote>&ldquo;{item.original_text}&rdquo;</blockquote>
                    </div>
                    <p>
                      <strong>Why it needs work:</strong> {item.issue}
                    </p>
                    <p>
                      <strong>Truthful evidence to add:</strong> {item.evidence_needed}
                    </p>
                    <div className="rm-rewrite-suggestion">
                      <span className="rm-sub-label">Truthful Rewrite Direction</span>
                      <p>{item.suggested_rewrite}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Strengths & Areas for Improvement */}
          <div className="rm-analyzer-grid">
            <div className="rm-gemini-box">
              <h4>Key Strengths</h4>
              <ul className="rm-callout-list is-emerald">
                {(critique.strengths || []).map((item, idx) => (
                  <li key={`str-${idx}`}>{item}</li>
                ))}
              </ul>
            </div>
            <div className="rm-gemini-box">
              <h4>Areas for Improvement</h4>
              <ul className="rm-callout-list is-amber">
                {(critique.areas_for_improvement || []).map((item, idx) => (
                  <li key={`imp-${idx}`}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Role-Specific Suitability & Recommendations */}
          {critique.role_suitability && (
            <div className="rm-gemini-box rm-role-suitability-box">
              <div className="rm-finding-title">
                <Target size={15} className="rm-tone-lavender" />
                <h4>
                  Role Suitability:{" "}
                  {critique.role_suitability.target_role || "Target Role"}
                </h4>
              </div>
              <p>{critique.role_suitability.suitability_summary}</p>

              <div className="rm-analyzer-grid rm-mt-sm">
                <div>
                  <span className="rm-sub-label">Role Skill Gaps</span>
                  <div className="rm-chip-list">
                    {(critique.role_suitability.key_skill_gaps || []).length > 0 ? (
                      critique.role_suitability.key_skill_gaps.map((gap) => (
                        <span key={gap} className="rm-chip rm-chip-danger">
                          {gap}
                        </span>
                      ))
                    ) : (
                      <span className="rm-muted-note">No major skill gaps flagged.</span>
                    )}
                  </div>
                </div>
                <div>
                  <span className="rm-sub-label">Missing Role-Relevant Information</span>
                  {(critique.role_suitability.missing_role_information || []).length > 0 ? (
                    <ul className="rm-bullet-list">
                      {critique.role_suitability.missing_role_information.map((m, i) => (
                        <li key={`mri-${i}`}>{m}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rm-muted-note">No major role-specific omissions detected.</p>
                  )}
                </div>
              </div>

              {critique.role_suitability.role_specific_recommendations?.length > 0 && (
                <div className="rm-mt-sm">
                  <span className="rm-sub-label">Role-Specific Recommendations</span>
                  <ul className="rm-callout-list is-lavender">
                    {critique.role_suitability.role_specific_recommendations.map(
                      (rec, idx) => (
                        <li key={`rsr-${idx}`}>{rec}</li>
                      )
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ResumeAnalyzer({
  latestAnalysis,
  savedAnalyses,
  builderSkills,
  matchResult,
  savingAnalysis,
  matchingRole,
  analyzing,
  analysisStage,
  analysisElapsedSec,
  canRetryAnalysis,
  onRetryAnalysis,
  onSaveAnalysis,
  onSelectSavedAnalysis,
  onDeleteSavedAnalysis,
  onRunCareerMatch,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const extracted = latestAnalysis?.extracted_data;
  const contact = extracted?.contact || {};
  const analyzedSkills = extracted?.skills || [];
  const geminiBlock = latestAnalysis?.gemini_analysis || {
    status:
      latestAnalysis?.ai_feedback_status === "succeeded"
        ? "succeeded"
        : latestAnalysis?.ai_feedback_status === "failed"
        ? "failed"
        : "unconfigured",
    error_message: latestAnalysis?.ai_feedback_note || "",
    critique: null,
  };

  return (
    <div className="rm-workspace-stack">
      {!latestAnalysis || !extracted ? (
        <section className="rm-card rm-empty-panel">
          <span className="rm-icon-badge rm-icon-lavender rm-icon-lg">
            <FileSearch size={24} />
          </span>
          <h3>No PDF Resume Analyzed Yet</h3>
          <p>
            Upload a PDF resume in the overview card above and click{" "}
            <strong>Analyze PDF</strong> to run Structural PyMuPDF Checks and
            Google Gemini AI Career Analysis.
          </p>
        </section>
      ) : (
        <>
          <section className="rm-analysis-banner">
            <div className="rm-analysis-banner-info">
              <div className="rm-analysis-banner-top">
                <h3>{latestAnalysis.file_name}</h3>
                <span className="rm-status-pill is-ready">
                  {extracted.page_count} page(s) • {extracted.word_count} words
                </span>
              </div>
              <p>
                {latestAnalysis.storage_saved
                  ? "Stored securely in your private Supabase resume bucket."
                  : "Extracted via PyMuPDF (private storage bucket not yet initialized in Supabase)."}
              </p>
            </div>

            {!latestAnalysis.id && (
              <button
                type="button"
                className="rm-btn rm-btn-primary"
                onClick={onSaveAnalysis}
                disabled={
                  savingAnalysis ||
                  geminiBlock.status === "queued" ||
                  geminiBlock.status === "processing"
                }
              >
                {savingAnalysis ? (
                  <>
                    <Loader2 size={15} className="rm-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <BookmarkCheck size={15} />
                    Save Analysis
                  </>
                )}
              </button>
            )}
          </section>

          {/* SECTION B: GEMINI AI CAREER ANALYSIS */}
          <GeminiAnalysisSection
            gemini={geminiBlock}
            analyzing={analyzing}
            analysisStage={analysisStage}
            analysisElapsedSec={analysisElapsedSec}
            canRetryAnalysis={canRetryAnalysis}
            onRetryAnalysis={onRetryAnalysis}
          />

          {/* SECTION A: STRUCTURAL RESUME CHECKS (Deterministic PyMuPDF) */}
          <div className="rm-section-banner-label">
            <span className="rm-section-tag">
              SECTION A • DETERMINISTIC PYMUPDF CHECKS
            </span>
            <h3>Structural Resume Checks</h3>
          </div>

          <div className="rm-analyzer-grid">
            <section className="rm-card">
              <div className="rm-card-header">
                <div className="rm-card-title-group">
                  <span className="rm-icon-badge rm-icon-blue">
                    <FileSearch size={18} />
                  </span>
                  <div>
                    <h2>Extracted Resume Information</h2>
                    <p>Parsed directly from your PDF using PyMuPDF.</p>
                  </div>
                </div>
              </div>

              <div className="rm-contact-grid">
                <div className="rm-contact-item">
                  <User size={14} />
                  <div>
                    <span>Name</span>
                    <strong>{contact.name || "Not detected"}</strong>
                  </div>
                </div>
                <div className="rm-contact-item">
                  <Mail size={14} />
                  <div>
                    <span>Email</span>
                    <strong>{contact.email || "Not detected"}</strong>
                  </div>
                </div>
                <div className="rm-contact-item">
                  <Phone size={14} />
                  <div>
                    <span>Phone</span>
                    <strong>{contact.phone || "Not detected"}</strong>
                  </div>
                </div>
                <div className="rm-contact-item">
                  <Globe size={14} />
                  <div>
                    <span>Profiles</span>
                    <strong>
                      {[contact.linkedin, contact.github]
                        .filter(Boolean)
                        .join(" • ") || "Not detected"}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="rm-extracted-block">
                <h4>Detected Skills ({analyzedSkills.length})</h4>
                {analyzedSkills.length > 0 ? (
                  <div className="rm-chip-list">
                    {analyzedSkills.map((skill) => (
                      <span key={skill} className="rm-chip rm-chip-lavender">
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rm-muted-note">No skills detected in PDF text.</p>
                )}
              </div>

              {[
                ["Education", extracted.education],
                ["Projects", extracted.projects],
                ["Experience", extracted.experience],
                ["Certifications", extracted.certifications],
              ].map(([label, items]) => (
                <div className="rm-extracted-block" key={label}>
                  <h4>
                    {label} ({items?.length || 0})
                  </h4>
                  {items?.length > 0 ? (
                    <ul className="rm-bullet-list">
                      {items.map((line, idx) => (
                        <li key={`${label}-${idx}`}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rm-muted-note">
                      No {label.toLowerCase()} lines detected.
                    </p>
                  )}
                </div>
              ))}
            </section>

            <section className="rm-card rm-findings-card">
              <div className="rm-card-header">
                <div className="rm-card-title-group">
                  <span className="rm-icon-badge rm-icon-amber">
                    <Lightbulb size={18} />
                  </span>
                  <div>
                    <h2>Formatting &amp; Missing Section Checks</h2>
                    <p>Deterministic rule-based checks on structure and completeness.</p>
                  </div>
                </div>
              </div>

              <div className="rm-finding-group">
                <div className="rm-finding-title">
                  <AlertTriangle size={15} className="rm-tone-amber" />
                  <h4>Missing Sections</h4>
                </div>
                {latestAnalysis.missing_sections?.length > 0 ? (
                  <div className="rm-chip-list">
                    {latestAnalysis.missing_sections.map((section) => (
                      <span key={section} className="rm-chip rm-chip-warning">
                        {section}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rm-good-note">
                    <CheckCircle2 size={15} />
                    All standard resume sections were detected.
                  </p>
                )}
              </div>

              <div className="rm-finding-group">
                <div className="rm-finding-title">
                  <Info size={15} className="rm-tone-blue" />
                  <h4>Formatting &amp; Clarity Checks</h4>
                </div>
                {latestAnalysis.unclear_items?.length > 0 ? (
                  <ul className="rm-callout-list is-amber">
                    {latestAnalysis.unclear_items.map((item, idx) => (
                      <li key={`unclear-${idx}`}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="rm-good-note">
                    <CheckCircle2 size={15} />
                    No major structural clarity issues detected.
                  </p>
                )}
              </div>

              <div className="rm-finding-group">
                <div className="rm-finding-title">
                  <Lightbulb size={15} className="rm-tone-lavender" />
                  <h4>Structural Suggestions</h4>
                </div>
                <ul className="rm-callout-list is-lavender">
                  {(latestAnalysis.suggestions || []).map((tip, idx) => (
                    <li key={`tip-${idx}`}>{tip}</li>
                  ))}
                </ul>
              </div>
            </section>
          </div>
        </>
      )}

      <CareerMatcher
        builderSkills={builderSkills}
        analyzedSkills={analyzedSkills}
        matchResult={matchResult}
        matching={matchingRole}
        onRunMatch={onRunCareerMatch}
      />

      <section className="rm-card">
        <div className="rm-card-header">
          <div className="rm-card-title-group">
            <span className="rm-icon-badge rm-icon-blue">
              <Clock size={18} />
            </span>
            <div>
              <h2>Saved Analysis History ({savedAnalyses.length})</h2>
              <p>Revisit or remove previously saved resume analysis snapshots.</p>
            </div>
          </div>
        </div>

        {savedAnalyses.length === 0 ? (
          <p className="rm-muted-note">
            No saved analyses yet. Analyze a PDF above and click{" "}
            <strong>Save Analysis</strong> to keep a record in Supabase.
          </p>
        ) : (
          <div className="rm-history-list">
            {savedAnalyses.map((item) => (
              <div className="rm-history-row" key={item.id}>
                <div className="rm-history-meta">
                  <strong>{item.file_name}</strong>
                  <span>
                    {formatShortDate(item.created_at)} •{" "}
                    {item.extracted_data?.skills?.length || 0} skills •{" "}
                    {item.ai_feedback_status === "succeeded"
                      ? "Gemini AI included"
                      : "Structural checks"}
                    {item.target_role ? ` • Role: ${item.target_role}` : ""}
                  </span>
                </div>

                <div className="rm-history-actions">
                  <button
                    type="button"
                    className="rm-btn rm-btn-secondary rm-btn-sm"
                    onClick={() => onSelectSavedAnalysis(item)}
                  >
                    <Eye size={14} />
                    View
                  </button>

                  {confirmDeleteId === item.id ? (
                    <>
                      <button
                        type="button"
                        className="rm-btn rm-btn-danger rm-btn-sm"
                        onClick={async () => {
                          await onDeleteSavedAnalysis(item.id);
                          setConfirmDeleteId(null);
                        }}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="rm-btn rm-btn-secondary rm-btn-sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="rm-btn rm-btn-danger-ghost rm-btn-sm"
                      onClick={() => setConfirmDeleteId(item.id)}
                    >
                      <Trash2 size={14} />
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default ResumeAnalyzer;
