import { useState } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Eye,
  FileSearch,
  Globe,
  Info,
  Lightbulb,
  Loader2,
  Mail,
  Phone,
  ShieldAlert,
  Trash2,
  User,
} from "lucide-react";
import { formatShortDate } from "../../utils/resumeHelpers";
import CareerMatcher from "./CareerMatcher";

function ResumeAnalyzer({
  latestAnalysis,
  savedAnalyses,
  builderSkills,
  matchResult,
  savingAnalysis,
  matchingRole,
  onSaveAnalysis,
  onSelectSavedAnalysis,
  onDeleteSavedAnalysis,
  onRunCareerMatch,
}) {
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const extracted = latestAnalysis?.extracted_data;
  const contact = extracted?.contact || {};
  const analyzedSkills = extracted?.skills || [];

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
            <strong>Analyze PDF</strong> to inspect extracted sections, missing
            details, and improvement suggestions.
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
              {latestAnalysis.ai_feedback_note && (
                <div className="rm-ai-notice">
                  <ShieldAlert size={15} />
                  <span>{latestAnalysis.ai_feedback_note}</span>
                </div>
              )}
            </div>

            {!latestAnalysis.id && (
              <button
                type="button"
                className="rm-btn rm-btn-primary"
                onClick={onSaveAnalysis}
                disabled={savingAnalysis}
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
                    <h2>Review Findings & Suggestions</h2>
                    <p>Structural checks to improve ATS clarity and completeness.</p>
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
                  <h4>Unclear or Weak Areas</h4>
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
                    No major clarity issues detected.
                  </p>
                )}
              </div>

              <div className="rm-finding-group">
                <div className="rm-finding-title">
                  <Lightbulb size={15} className="rm-tone-lavender" />
                  <h4>Improvement Suggestions</h4>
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
              <p>Revisit or remove previously saved PyMuPDF analysis snapshots.</p>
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
                    {item.missing_sections?.length || 0} missing sections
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
