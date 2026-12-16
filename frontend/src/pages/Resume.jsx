import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Loader2,
  PenLine,
  RefreshCw,
  ScanSearch,
} from "lucide-react";
import ResumeOverview from "../components/resume/ResumeOverview";
import ResumeBuilder from "../components/resume/ResumeBuilder";
import ResumeAnalyzer from "../components/resume/ResumeAnalyzer";
import ResumePreview from "../components/resume/ResumePreview";
import { useAuth } from "../context/AuthContext";
import {
  createResume,
  deleteResume,
  deleteResumeAnalysis,
  exportResumePdf,
  getMyResumeAnalyses,
  getMyResumes,
  getResumeAnalysisJob,
  matchResumeToRole,
  saveResumeAnalysis,
  startResumeAnalysisJob,
  updateResume,
} from "../services/api";
import {
  calculateResumeCompletion,
  createInitialResumeContent,
  normalizeResumeContent,
} from "../utils/resumeHelpers";
import "../styles/resume.css";

const WORKSPACE_TABS = [
  { id: "builder", label: "Resume Builder", icon: PenLine },
  { id: "analyzer", label: "Resume Analyzer", icon: ScanSearch },
  { id: "preview", label: "Resume Preview", icon: Eye },
];

function Resume() {
  const { session } = useAuth();
  const accessToken = session?.access_token;

  const [activeTab, setActiveTab] = useState("builder");
  const [resumes, setResumes] = useState([]);
  const [savedAnalyses, setSavedAnalyses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Builder draft state
  const [activeResumeId, setActiveResumeId] = useState(null);
  const [title, setTitle] = useState("My CareerMind Resume");
  const [template, setTemplate] = useState("classic");
  const [content, setContent] = useState(() => createInitialResumeContent());
  const [savingResume, setSavingResume] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Analyzer & Matcher state
  const [latestAnalysis, setLatestAnalysis] = useState(null);
  const [analyzingPdf, setAnalyzingPdf] = useState(false);
  const [activeJobId, setActiveJobId] = useState(null);
  const [savingAnalysis, setSavingAnalysis] = useState(false);
  const [matchResult, setMatchResult] = useState(null);
  const [matchingRole, setMatchingRole] = useState(false);

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function loadResumeWorkspace() {
      setLoading(true);
      setPageError("");
      try {
        const [savedResumes, analyses] = await Promise.all([
          getMyResumes(accessToken, { signal: controller.signal }),
          getMyResumeAnalyses(accessToken, { signal: controller.signal }),
        ]);

        if (cancelled) return;

        setResumes(savedResumes);
        setSavedAnalyses(analyses);

        if (savedResumes.length > 0) {
          const first = savedResumes[0];
          setActiveResumeId(first.id);
          setTitle(first.title || "My CareerMind Resume");
          setTemplate(first.template || "classic");
          setContent(normalizeResumeContent(first.content));
        }

        if (analyses.length > 0) {
          setLatestAnalysis(analyses[0]);
          if (analyses[0].career_match) {
            setMatchResult(analyses[0].career_match);
          }
        }
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setPageError(err.message || "Failed to load resume workspace.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadResumeWorkspace();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  function handleSelectResume(resumeId) {
    const found = resumes.find((item) => item.id === resumeId);
    if (!found) return;
    setActiveResumeId(found.id);
    setTitle(found.title || "Untitled Resume");
    setTemplate(found.template || "classic");
    setContent(normalizeResumeContent(found.content));
    setStatusMessage("");
    setPageError("");
  }

  function handleNewDraft() {
    setActiveResumeId(null);
    setTitle("New Resume Draft");
    setTemplate("classic");
    setContent(createInitialResumeContent());
    setStatusMessage("");
    setPageError("");
  }

  async function handleSaveResume() {
    if (!accessToken) return;
    setSavingResume(true);
    setPageError("");
    setStatusMessage("");

    try {
      const payload = {
        title: title.trim(),
        template,
        content,
      };

      if (activeResumeId) {
        const updated = await updateResume(activeResumeId, payload, accessToken);
        setResumes((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        setStatusMessage("Resume updated and saved to Supabase.");
      } else {
        const created = await createResume(payload, accessToken);
        setResumes((prev) => [created, ...prev]);
        setActiveResumeId(created.id);
        setStatusMessage("Resume created and saved to Supabase.");
      }
    } catch (err) {
      setPageError(err.message || "Unable to save resume.");
    } finally {
      setSavingResume(false);
    }
  }

  async function handleDeleteResume(resumeId) {
    if (!accessToken) return;
    setPageError("");
    setStatusMessage("");

    try {
      await deleteResume(resumeId, accessToken);
      const remaining = resumes.filter((item) => item.id !== resumeId);
      setResumes(remaining);
      if (remaining.length > 0) {
        const next = remaining[0];
        setActiveResumeId(next.id);
        setTitle(next.title);
        setTemplate(next.template);
        setContent(normalizeResumeContent(next.content));
      } else {
        handleNewDraft();
      }
      setStatusMessage("Saved resume deleted.");
    } catch (err) {
      setPageError(err.message || "Unable to delete resume.");
    }
  }

  async function handleExportPdf() {
    if (!accessToken) return;
    setExportingPdf(true);
    setPageError("");
    setStatusMessage("");

    try {
      const blob = await exportResumePdf(
        { title: title.trim() || "CareerMind Resume", template, content },
        accessToken
      );
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const safeName = (title.trim() || "CareerMind_Resume")
        .replace(/[^A-Za-z0-9_-]+/g, "_")
        .slice(0, 60);
      anchor.href = url;
      anchor.download = `${safeName}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
      setStatusMessage("ATS-friendly PDF downloaded.");
    } catch (err) {
      setPageError(err.message || "Unable to export PDF.");
    } finally {
      setExportingPdf(false);
    }
  }

  useEffect(() => {
    if (!activeJobId || !accessToken) {
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;
    let timerId = null;

    async function pollJob() {
      try {
        const job = await getResumeAnalysisJob(activeJobId, accessToken, {
          signal: controller.signal,
        });
        if (cancelled) return;

        if (job.result) {
          setLatestAnalysis(job.result);
          if (job.result.career_match) {
            setMatchResult(job.result.career_match);
          }
        }

        if (job.status === "completed") {
          setActiveJobId(null);
          const geminiStatus = job.result?.gemini_analysis?.status;
          if (geminiStatus === "succeeded") {
            setStatusMessage("Google Gemini resume analysis completed.");
          } else if (geminiStatus === "failed") {
            setStatusMessage(
              "Structural PyMuPDF checks are ready. Google Gemini could not complete the AI critique."
            );
          } else {
            setStatusMessage("Resume analysis completed.");
          }
          return;
        }

        if (job.status === "failed") {
          setActiveJobId(null);
          setPageError(
            job.error_message ||
              "Background Gemini analysis failed. Structural PyMuPDF checks remain available."
          );
          return;
        }

        timerId = window.setTimeout(pollJob, 2500);
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setActiveJobId(null);
          setPageError(
            err.message || "Lost connection while checking resume analysis status."
          );
        }
      }
    }

    timerId = window.setTimeout(pollJob, 2000);

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      controller.abort();
    };
  }, [activeJobId, accessToken]);

  async function handleAnalyzePdf(file, targetRole) {
    if (!accessToken || analyzingPdf || activeJobId) return;
    setAnalyzingPdf(true);
    setPageError("");
    setStatusMessage("");

    try {
      const job = await startResumeAnalysisJob(file, targetRole, accessToken);
      if (job.result) {
        setLatestAnalysis(job.result);
        if (job.result.career_match) {
          setMatchResult(job.result.career_match);
        }
      }

      if (job.status === "queued" || job.status === "processing") {
        setActiveJobId(job.job_id);
        setStatusMessage(
          job.deduplicated
            ? "An analysis for this resume is already running in the background."
            : "PDF extracted with PyMuPDF. Gemini AI critique is running in the background..."
        );
      } else if (job.status === "failed") {
        setPageError(
          job.error_message || "Resume analysis could not be completed."
        );
      } else {
        setStatusMessage("Resume analysis completed.");
      }
    } catch (err) {
      setPageError(err.message || "Unable to start PDF resume analysis.");
    } finally {
      setAnalyzingPdf(false);
    }
  }

  async function handleSaveAnalysis() {
    if (!accessToken || !latestAnalysis) return;
    setSavingAnalysis(true);
    setPageError("");
    setStatusMessage("");

    try {
      const payload = {
        resume_id: activeResumeId || null,
        file_name: latestAnalysis.file_name,
        storage_path: latestAnalysis.storage_path || null,
        extracted_data: latestAnalysis.extracted_data,
        missing_sections: latestAnalysis.missing_sections || [],
        unclear_items: latestAnalysis.unclear_items || [],
        suggestions: latestAnalysis.suggestions || [],
        target_role: latestAnalysis.career_match?.target_role || null,
        career_match: latestAnalysis.career_match || null,
        ai_feedback_status: latestAnalysis.ai_feedback_status || "unconfigured",
        gemini_analysis: latestAnalysis.gemini_analysis || null,
      };
      const saved = await saveResumeAnalysis(payload, accessToken);
      setSavedAnalyses((prev) => [saved, ...prev]);
      setLatestAnalysis({
        ...latestAnalysis,
        id: saved.id,
        created_at: saved.created_at,
      });
      setStatusMessage("Resume analysis saved to Supabase.");
    } catch (err) {
      setPageError(err.message || "Unable to save resume analysis.");
    } finally {
      setSavingAnalysis(false);
    }
  }

  function handleSelectSavedAnalysis(savedItem) {
    setLatestAnalysis(savedItem);
    if (savedItem.career_match) {
      setMatchResult(savedItem.career_match);
    }
    setStatusMessage(`Loaded saved analysis for ${savedItem.file_name}.`);
  }

  async function handleDeleteSavedAnalysis(analysisId) {
    if (!accessToken) return;
    setPageError("");
    setStatusMessage("");
    try {
      await deleteResumeAnalysis(analysisId, accessToken);
      setSavedAnalyses((prev) => prev.filter((item) => item.id !== analysisId));
      if (latestAnalysis?.id === analysisId) {
        setLatestAnalysis(null);
      }
      setStatusMessage("Saved analysis deleted.");
    } catch (err) {
      setPageError(err.message || "Unable to delete saved analysis.");
    }
  }

  async function handleRunCareerMatch(skills, targetRole) {
    if (!accessToken) return;
    setMatchingRole(true);
    setPageError("");
    setStatusMessage("");

    try {
      const result = await matchResumeToRole(skills, targetRole, accessToken);
      setMatchResult(result);
      setStatusMessage(`Compared your skills against ${result.target_role}.`);
    } catch (err) {
      setPageError(err.message || "Unable to compare skills with role.");
    } finally {
      setMatchingRole(false);
    }
  }

  const completion = calculateResumeCompletion(content);

  return (
    <div className="rm-page">
      {/* 1. PAGE HEADER */}
      <header className="rm-hero">
        <div className="rm-hero-copy">
          <p className="rm-eyebrow">
            <FileText size={14} />
            CAREER TOOLS
          </p>
          <h1>Resume Builder &amp; Analyzer</h1>
          <p className="rm-hero-subtitle">
            Build a professional resume and discover opportunities to improve it.
          </p>
        </div>

        <div className="rm-hero-actions">
          <button
            type="button"
            className="rm-btn rm-btn-secondary"
            onClick={() => setActiveTab("preview")}
          >
            <Eye size={16} />
            Preview Resume
          </button>
          <button
            type="button"
            className="rm-btn rm-btn-primary"
            onClick={handleExportPdf}
            disabled={exportingPdf}
          >
            {exportingPdf ? (
              <>
                <Loader2 size={16} className="rm-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download size={16} />
                Download PDF
              </>
            )}
          </button>
        </div>
      </header>

      {/* 2. RESUME OVERVIEW (Upload + Completion) */}
      <ResumeOverview
        completion={completion}
        resumesCount={resumes.length}
        savedAnalysesCount={savedAnalyses.length}
        activeTemplate={template}
        latestAnalysis={latestAnalysis}
        analyzing={analyzingPdf || Boolean(activeJobId)}
        onAnalyzePdf={handleAnalyzePdf}
        onOpenAnalyzerTab={() => setActiveTab("analyzer")}
      />

      {/* Feedback alerts */}
      {pageError && (
        <div className="rm-alert rm-alert-error" role="alert">
          <div className="rm-alert-text">
            <AlertCircle size={17} />
            <span>{pageError}</span>
          </div>
          <button
            type="button"
            className="rm-btn rm-btn-secondary rm-btn-sm"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="rm-alert rm-alert-success" role="status">
          <div className="rm-alert-text">
            <CheckCircle2 size={17} />
            <span>{statusMessage}</span>
          </div>
        </div>
      )}

      {/* Workspace segmented tabs */}
      <nav className="rm-tabs" role="tablist" aria-label="Resume sections">
        {WORKSPACE_TABS.map((tab) => {
          const IconComponent = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`rm-tab ${isActive ? "is-active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <IconComponent size={16} />
              <span>{tab.label}</span>
              {tab.id === "analyzer" && latestAnalysis && (
                <span className="rm-tab-dot" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Workspace View */}
      {loading ? (
        <section className="rm-card rm-loading-card">
          <Loader2 size={22} className="rm-spin" />
          <span>Loading your saved resumes and analysis history...</span>
        </section>
      ) : activeTab === "builder" ? (
        <ResumeBuilder
          resumes={resumes}
          activeResumeId={activeResumeId}
          title={title}
          template={template}
          content={content}
          saving={savingResume}
          exporting={exportingPdf}
          onSelectResume={handleSelectResume}
          onNewDraft={handleNewDraft}
          onTitleChange={setTitle}
          onTemplateChange={setTemplate}
          onContentChange={setContent}
          onSaveResume={handleSaveResume}
          onDeleteResume={handleDeleteResume}
          onExportPdf={handleExportPdf}
        />
      ) : activeTab === "analyzer" ? (
        <ResumeAnalyzer
          latestAnalysis={latestAnalysis}
          savedAnalyses={savedAnalyses}
          builderSkills={content.skills}
          matchResult={matchResult}
          savingAnalysis={savingAnalysis}
          matchingRole={matchingRole}
          onSaveAnalysis={handleSaveAnalysis}
          onSelectSavedAnalysis={handleSelectSavedAnalysis}
          onDeleteSavedAnalysis={handleDeleteSavedAnalysis}
          onRunCareerMatch={handleRunCareerMatch}
        />
      ) : (
        <ResumePreview
          template={template}
          content={content}
          exporting={exportingPdf}
          onTemplateChange={setTemplate}
          onExportPdf={handleExportPdf}
          fullWidth
        />
      )}
    </div>
  );
}

export default Resume;
