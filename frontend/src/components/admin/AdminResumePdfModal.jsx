import { useEffect, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  fetchAdminStudentResumePageImage,
  fetchAdminStudentResumePdf,
  getAdminStudentResumePdfMeta,
} from "../../services/api";

const ZOOM_STEPS = [0.75, 1.0, 1.25, 1.5, 1.75, 2.0];

export default function AdminResumePdfModal({
  profileId,
  studentName,
  resume,
  onClose,
}) {
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomIndex, setZoomIndex] = useState(1); // 1.0 (100%)
  const [resolvedFilename, setResolvedFilename] = useState(
    resume?.file_name || resume?.title || "student_resume.pdf"
  );

  const [metaLoading, setMetaLoading] = useState(true);
  const [pageLoading, setPageLoading] = useState(false);
  const [pageImageUrl, setPageImageUrl] = useState("");
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const zoom = ZOOM_STEPS[zoomIndex] || 1.0;

  // Escape key closes modal
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // 1. Load PDF metadata (page count & safe filename)
  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadMeta() {
      setMetaLoading(true);
      setError("");
      setPageCount(0);
      setCurrentPage(1);
      try {
        const meta = await getAdminStudentResumePdfMeta(profileId, resume.id, {
          recordKind: resume.record_kind || "uploaded_pdf",
          signal: controller.signal,
        });
        if (!isActive) return;
        setPageCount(Number(meta?.page_count || 1));
        if (meta?.filename) {
          setResolvedFilename(meta.filename);
        }
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(err?.message || "Unable to load student resume PDF.");
      } finally {
        if (isActive) {
          setMetaLoading(false);
        }
      }
    }

    loadMeta();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [profileId, resume.id, resume.record_kind, reloadNonce]);

  // 2. Load current PDF page image at active zoom level
  useEffect(() => {
    if (metaLoading || pageCount < 1) {
      return;
    }

    const controller = new AbortController();
    let isActive = true;
    let objectUrl = "";

    async function loadPage() {
      setPageLoading(true);
      setError("");
      try {
        const blob = await fetchAdminStudentResumePageImage(
          profileId,
          resume.id,
          currentPage,
          {
            recordKind: resume.record_kind || "uploaded_pdf",
            zoom,
            signal: controller.signal,
          }
        );
        if (!isActive) return;
        objectUrl = URL.createObjectURL(blob);
        setPageImageUrl(objectUrl);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(err?.message || "Unable to render resume page preview.");
      } finally {
        if (isActive) {
          setPageLoading(false);
        }
      }
    }

    loadPage();
    return () => {
      isActive = false;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [
    profileId,
    resume.id,
    resume.record_kind,
    currentPage,
    zoom,
    metaLoading,
    pageCount,
    reloadNonce,
  ]);

  const handleDownload = async () => {
    setDownloading(true);
    setDownloadError("");
    try {
      const { blob, filename } = await fetchAdminStudentResumePdf(
        profileId,
        resume.id,
        {
          recordKind: resume.record_kind || "uploaded_pdf",
          download: true,
          fallbackFileName: resolvedFilename,
        }
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename || resolvedFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err?.message || "Failed to download resume PDF.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="admin-pdf-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Resume PDF preview: ${resume.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="admin-pdf-modal">
        {/* Top Header */}
        <header className="admin-pdf-header">
          <div className="admin-pdf-title-wrap">
            <div className="admin-pdf-icon">
              <FileText size={16} />
            </div>
            <div>
              <h2>{resume.title}</h2>
              <p>
                {studentName}
                {resolvedFilename && resolvedFilename !== resume.title
                  ? ` · ${resolvedFilename}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="admin-pdf-header-actions">
            <button
              type="button"
              className="admin-primary-btn admin-pdf-download-btn"
              onClick={handleDownload}
              disabled={downloading}
            >
              <Download size={14} />
              {downloading ? "Downloading..." : "Download PDF"}
            </button>
            <button
              type="button"
              className="admin-collapse-btn"
              onClick={onClose}
              aria-label="Close resume viewer"
            >
              <X size={16} />
            </button>
          </div>
        </header>

        {/* Controls Toolbar: Page Navigation & Zoom */}
        <div className="admin-pdf-toolbar">
          <div className="admin-pdf-control-group" aria-label="Page navigation">
            <button
              type="button"
              className="admin-pdf-tool-btn"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={metaLoading || currentPage <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft size={15} />
              Prev
            </button>
            <span className="admin-pdf-indicator">
              {pageCount > 0 ? `Page ${currentPage} of ${pageCount}` : "Loading..."}
            </span>
            <button
              type="button"
              className="admin-pdf-tool-btn"
              onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
              disabled={metaLoading || pageCount === 0 || currentPage >= pageCount}
              aria-label="Next page"
            >
              Next
              <ChevronRight size={15} />
            </button>
          </div>

          <div className="admin-pdf-control-group" aria-label="Zoom controls">
            <button
              type="button"
              className="admin-pdf-tool-btn"
              onClick={() => setZoomIndex((idx) => Math.max(0, idx - 1))}
              disabled={zoomIndex <= 0}
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <span className="admin-pdf-indicator">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="admin-pdf-tool-btn"
              onClick={() =>
                setZoomIndex((idx) => Math.min(ZOOM_STEPS.length - 1, idx + 1))
              }
              disabled={zoomIndex >= ZOOM_STEPS.length - 1}
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="admin-pdf-tool-btn"
              onClick={() => setZoomIndex(1)}
              disabled={zoomIndex === 1}
              aria-label="Reset zoom to 100%"
            >
              <RotateCcw size={14} />
              Reset
            </button>
          </div>
        </div>

        {downloadError && (
          <div className="admin-alert is-error admin-pdf-banner" role="alert">
            <div className="admin-alert-body">
              <AlertCircle size={15} />
              <span>{downloadError}</span>
            </div>
          </div>
        )}

        {/* PDF Preview Stage */}
        <div className="admin-pdf-stage">
          {error ? (
            <div className="admin-alert is-error" role="alert">
              <div className="admin-alert-body">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
              <button
                type="button"
                className="admin-refresh-btn"
                onClick={() => setReloadNonce((n) => n + 1)}
              >
                Retry
              </button>
            </div>
          ) : metaLoading || (pageLoading && !pageImageUrl) ? (
            <div className="admin-pdf-skeleton" aria-busy="true">
              Loading PDF preview...
            </div>
          ) : (
            <div className="admin-pdf-page-frame">
              {pageLoading && (
                <div className="admin-pdf-loading-pill">Rendering page...</div>
              )}
              {pageImageUrl && (
                <img
                  src={pageImageUrl}
                  alt={`${resume.title} — Page ${currentPage}`}
                  className="admin-pdf-page-img"
                  style={{ width: `${Math.round(680 * zoom)}px` }}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
