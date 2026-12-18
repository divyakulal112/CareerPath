import { useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  FileCheck2,
  FileText,
  Layers,
  Loader2,
  Sparkles,
  Upload,
  UploadCloud,
} from "lucide-react";
import { AnimatedCounter, ProgressRing, SpotlightCard } from "../ui";
import { TARGET_ROLES, validatePdfFile } from "../../utils/resumeHelpers";

function ResumeOverview({
  completion,
  resumesCount,
  savedAnalysesCount,
  activeTemplate,
  latestAnalysis,
  analyzing,
  analysisStage,
  onAnalyzePdf,
  onOpenAnalyzerTab,
}) {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [targetRole, setTargetRole] = useState("");
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  function acceptFile(file) {
    if (!file) return;
    const error = validatePdfFile(file);
    if (error) {
      setSelectedFile(null);
      setFileError(error);
      return;
    }
    setFileError("");
    setSelectedFile(file);
  }

  function handleFileInputChange(event) {
    const file = event.target.files?.[0] || null;
    acceptFile(file);
  }

  function handleDragOver(event) {
    event.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(event) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0] || null;
    acceptFile(file);
  }

  async function handleAnalyzeClick() {
    if (analyzing) return;
    const error = validatePdfFile(selectedFile);
    if (error) {
      setFileError(error);
      return;
    }
    setFileError("");
    await onAnalyzePdf(selectedFile, targetRole);
    onOpenAnalyzerTab();
  }

  const uploadedFileName =
    selectedFile?.name || latestAnalysis?.file_name || null;
  const uploadStatusLabel = analyzing
    ? analysisStage === "uploading"
      ? "Uploading & extracting PDF..."
      : analysisStage === "queued"
      ? "PDF extracted • Queued for Gemini..."
      : "Gemini AI analyzing resume..."
    : selectedFile
    ? `Ready to analyze (${(selectedFile.size / 1024).toFixed(1)} KB)`
    : latestAnalysis
    ? latestAnalysis.storage_saved
      ? "Analyzed & stored privately"
      : "Analyzed with PyMuPDF"
    : "No PDF uploaded yet";

  return (
    <section className="rm-overview-grid" aria-label="Resume overview">
      <SpotlightCard className="rm-card rm-upload-card">
        <div className="rm-card-header">
          <div className="rm-card-title-group">
            <span className="rm-icon-badge rm-icon-lavender">
              <UploadCloud size={18} />
            </span>
            <div>
              <h2>Upload Resume PDF</h2>
              <p>Drag and drop your PDF resume for instant PyMuPDF extraction and review.</p>
            </div>
          </div>
          <span
            className={`rm-status-pill ${
              analyzing
                ? "is-loading"
                : latestAnalysis || selectedFile
                ? "is-ready"
                : "is-idle"
            }`}
          >
            {uploadStatusLabel}
          </span>
        </div>

        <div
          className={`rm-dropzone ${isDragging ? "is-dragging" : ""} ${
            selectedFile ? "has-file" : ""
          }`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => {
            if (!analyzing) fileInputRef.current?.click();
          }}
          role="button"
          tabIndex={analyzing ? -1 : 0}
          aria-disabled={analyzing}
          onKeyDown={(e) => {
            if (!analyzing && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="rm-hidden-input"
            disabled={analyzing}
            onChange={handleFileInputChange}
          />
          <div className="rm-dropzone-icon">
            <UploadCloud size={26} />
          </div>
          <p className="rm-dropzone-title">
            {selectedFile
              ? selectedFile.name
              : "Drop your PDF resume here, or click to browse"}
          </p>
          <p className="rm-dropzone-sub">
            Supports selectable-text PDF files up to 5 MB
          </p>
        </div>

        {fileError && (
          <p className="rm-inline-error" role="alert">
            {fileError}
          </p>
        )}

        <div className="rm-upload-footer">
          <div className="rm-upload-file-meta">
            <FileText size={16} />
            <span>
              {uploadedFileName
                ? `Current file: ${uploadedFileName}`
                : "No file selected"}
            </span>
          </div>

          <div className="rm-upload-controls">
            <select
              aria-label="Optional target career role"
              className="rm-select-compact"
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
            >
              <option value="">Target role (optional)</option>
              {TARGET_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="rm-btn rm-btn-secondary"
              disabled={analyzing}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={15} />
              Upload PDF
            </button>

            <button
              type="button"
              className="rm-btn rm-btn-primary"
              onClick={handleAnalyzeClick}
              disabled={analyzing || !selectedFile}
            >
              {analyzing ? (
                <>
                  <Loader2 size={15} className="rm-spin" />
                  Analyzing...
                </>
              ) : (
                <>
                  <Sparkles size={15} />
                  Analyze PDF
                </>
              )}
            </button>
          </div>
        </div>
      </SpotlightCard>

      <SpotlightCard className="rm-card rm-completion-card">
        <div className="rm-card-header">
          <div className="rm-card-title-group">
            <ProgressRing
              value={completion.percentage}
              size={64}
              strokeWidth={6}
              tone={completion.percentage === 100 ? "emerald" : "amber"}
              ariaLabel={`Resume completion ${completion.percentage} percent`}
            />
            <div>
              <h2>Resume Completion</h2>
              <p>
                {completion.completedCount} of {completion.totalCount} builder
                sections completed
              </p>
            </div>
          </div>
          <strong className="rm-completion-percent">
            <AnimatedCounter value={completion.percentage} suffix="%" />
          </strong>
        </div>

        <div
          className="rm-progress-track"
          role="progressbar"
          aria-label="Resume completion progress"
          aria-valuenow={completion.percentage}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="rm-progress-fill"
            style={{ width: `${completion.percentage}%` }}
          />
        </div>

        <ul className="rm-checklist-grid">
          {completion.checks.map((item) => (
            <li
              key={item.id}
              className={`rm-checklist-item ${item.done ? "is-done" : ""}`}
            >
              {item.done ? (
                <CheckCircle2 size={15} className="rm-check-done" />
              ) : (
                <Circle size={15} className="rm-check-pending" />
              )}
              <span>{item.label}</span>
            </li>
          ))}
        </ul>

        <div className="rm-mini-metrics">
          <div className="rm-mini-metric">
            <FileCheck2 size={15} />
            <div>
              <strong>
                <AnimatedCounter value={resumesCount} />
              </strong>
              <span>Saved Drafts</span>
            </div>
          </div>
          <div className="rm-mini-metric">
            <Sparkles size={15} />
            <div>
              <strong>
                <AnimatedCounter value={savedAnalysesCount} />
              </strong>
              <span>Saved Analyses</span>
            </div>
          </div>
          <div className="rm-mini-metric">
            <Layers size={15} />
            <div>
              <strong className="rm-capitalize">{activeTemplate}</strong>
              <span>ATS Template</span>
            </div>
          </div>
        </div>
      </SpotlightCard>
    </section>
  );
}

export default ResumeOverview;
