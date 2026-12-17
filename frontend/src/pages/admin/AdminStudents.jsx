import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Mic,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  fetchAdminStudentResumePdf,
  getAdminStudentDetail,
  getAdminStudents,
} from "../../services/api";
import AdminResumePdfModal from "../../components/admin/AdminResumePdfModal";

const PAGE_SIZE = 15;

function formatDate(isoString) {
  if (!isoString) return "—";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatAchievementKey(key) {
  if (!key) return "Milestone";
  return String(key)
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function AdminStudents() {
  // Search & filter state (mapped strictly to supported GET /api/admin/students params)
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [readinessFilter, setReadinessFilter] = useState("all");
  const [page, setPage] = useState(1);

  // Directory response state
  const [directory, setDirectory] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
    total_pages: 0,
    available_courses: [],
    available_graduation_years: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Student detail drawer state
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [detailReloadNonce, setDetailReloadNonce] = useState(0);

  // Resume PDF viewer & direct download state
  const [activePdfResume, setActivePdfResume] = useState(null);
  const [downloadingResumeKey, setDownloadingResumeKey] = useState("");
  const [resumeActionError, setResumeActionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadDirectory() {
      setLoading(true);
      setError("");
      try {
        const data = await getAdminStudents(
          {
            search: appliedSearch || undefined,
            course: courseFilter || undefined,
            graduation_year: yearFilter ? Number(yearFilter) : undefined,
            readiness: readinessFilter,
            page,
            page_size: PAGE_SIZE,
          },
          { signal: controller.signal }
        );
        if (!isActive) return;
        setDirectory({
          items: Array.isArray(data?.items) ? data.items : [],
          total: Number(data?.total || 0),
          page: Number(data?.page || 1),
          page_size: Number(data?.page_size || PAGE_SIZE),
          total_pages: Number(data?.total_pages || 0),
          available_courses: Array.isArray(data?.available_courses)
            ? data.available_courses
            : [],
          available_graduation_years: Array.isArray(
            data?.available_graduation_years
          )
            ? data.available_graduation_years
            : [],
        });
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(err?.message || "Failed to load student directory.");
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    }

    loadDirectory();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [
    appliedSearch,
    courseFilter,
    yearFilter,
    readinessFilter,
    page,
    reloadNonce,
  ]);

  useEffect(() => {
    if (!selectedProfileId) {
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    async function loadStudentDetail() {
      setDetailLoading(true);
      setDetailError("");
      try {
        const data = await getAdminStudentDetail(selectedProfileId, {
          signal: controller.signal,
        });
        if (!isActive) return;
        setDetailData(data || null);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setDetailError(err?.message || "Failed to load student details.");
      } finally {
        if (isActive) {
          setDetailLoading(false);
        }
      }
    }

    loadStudentDetail();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [selectedProfileId, detailReloadNonce]);

  const openDetailDrawer = useCallback((profileId) => {
    setDetailData(null);
    setDetailError("");
    setDetailLoading(true);
    setActivePdfResume(null);
    setResumeActionError("");
    setSelectedProfileId(profileId);
  }, []);

  const closeDetailDrawer = useCallback(() => {
    setActivePdfResume(null);
    setResumeActionError("");
    setSelectedProfileId(null);
    setDetailData(null);
    setDetailError("");
    setDetailLoading(false);
  }, []);

  const handleDirectResumeDownload = useCallback(
    async (resume) => {
      if (!selectedProfileId) return;
      const key = `${resume.record_kind}-${resume.id}`;
      setDownloadingResumeKey(key);
      setResumeActionError("");
      try {
        const { blob, filename } = await fetchAdminStudentResumePdf(
          selectedProfileId,
          resume.id,
          {
            recordKind: resume.record_kind || "uploaded_pdf",
            download: true,
            fallbackFileName: resume.file_name || resume.title,
          }
        );
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        setResumeActionError(
          err?.message || "Failed to download student resume PDF."
        );
      } finally {
        setDownloadingResumeKey("");
      }
    },
    [selectedProfileId]
  );

  useEffect(() => {
    if (!selectedProfileId || activePdfResume) return;
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        closeDetailDrawer();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedProfileId, activePdfResume, closeDetailDrawer]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleResetFilters = () => {
    setSearchInput("");
    setAppliedSearch("");
    setCourseFilter("");
    setYearFilter("");
    setReadinessFilter("all");
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    appliedSearch ||
      courseFilter ||
      yearFilter ||
      (readinessFilter && readinessFilter !== "all")
  );

  const rangeStart =
    directory.total === 0 ? 0 : (directory.page - 1) * directory.page_size + 1;
  const rangeEnd = Math.min(
    directory.page * directory.page_size,
    directory.total
  );

  return (
    <div className="admin-page">
      {/* Header */}
      <header className="admin-hero">
        <div>
          <span className="editorial-eyebrow">ADMINISTRATION · STUDENTS</span>
          <h1>Student Management</h1>
          <p className="admin-page-subtitle">
            Review student profiles, skill inventories, roadmap progress, and
            placement readiness across cohorts.
          </p>
        </div>

        <div className="admin-hero-right">
          <span className="admin-status-tag">
            <Users size={13} />
            {loading
              ? "Loading…"
              : `${directory.total} student${directory.total === 1 ? "" : "s"}`}
          </span>
          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "admin-spin" : ""} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </header>

      {/* Search & Filters */}
      <section className="admin-panel admin-filters-panel" aria-label="Search and filter students">
        <form className="admin-search-row" onSubmit={handleSearchSubmit}>
          <div className="admin-search-input-wrap">
            <Search size={15} className="admin-search-icon" aria-hidden="true" />
            <input
              type="text"
              className="admin-input"
              placeholder="Search by student name, course, specialization, or target role..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              maxLength={100}
              aria-label="Search students by name, course, specialization, or target role"
            />
            {searchInput && (
              <button
                type="button"
                className="admin-input-clear"
                onClick={() => {
                  setSearchInput("");
                  if (appliedSearch) {
                    setAppliedSearch("");
                    setPage(1);
                  }
                }}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button type="submit" className="admin-primary-btn" disabled={loading}>
            Search
          </button>
        </form>

        <div className="admin-filter-controls">
          <label className="admin-filter-field">
            <span>Course</span>
            <select
              className="admin-select"
              value={courseFilter}
              onChange={(e) => {
                setCourseFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All courses</option>
              {directory.available_courses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-filter-field">
            <span>Graduation Year</span>
            <select
              className="admin-select"
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All years</option>
              {directory.available_graduation_years.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Class of {yr}
                </option>
              ))}
            </select>
          </label>

          <label className="admin-filter-field">
            <span>Profile Readiness</span>
            <select
              className="admin-select"
              value={readinessFilter}
              onChange={(e) => {
                setReadinessFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All statuses</option>
              <option value="complete">Complete (100%)</option>
              <option value="incomplete">Incomplete (&lt;100%)</option>
            </select>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              className="admin-ghost-btn"
              onClick={handleResetFilters}
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* Error State */}
      {error && (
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
      )}

      {/* Student Directory Table */}
      <section className="admin-panel" aria-label="Student directory">
        <div className="admin-panel-head">
          <div>
            <h2>Student Directory</h2>
            <p>
              {loading
                ? "Loading student readiness records..."
                : directory.total > 0
                  ? `Showing ${rangeStart}–${rangeEnd} of ${directory.total} student${directory.total === 1 ? "" : "s"}`
                  : "No student records to display."}
            </p>
          </div>
        </div>

        {loading ? (
          <div className="admin-skeleton-stack" aria-busy="true">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="admin-row-skeleton" />
            ))}
          </div>
        ) : directory.items.length === 0 ? (
          <div className="admin-inline-empty">
            {hasActiveFilters ? (
              <div className="admin-empty-actions">
                <p>No students match your current search or filter criteria.</p>
                <button
                  type="button"
                  className="admin-refresh-btn"
                  onClick={handleResetFilters}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              "No student profiles have been created yet."
            )}
          </div>
        ) : (
          <>
            <div className="table-scroll-wrap">
              <table className="admin-table admin-students-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Course &amp; Cohort</th>
                    <th>Profile</th>
                    <th>Skills &amp; Roadmap</th>
                    <th>Resumes &amp; Prep</th>
                    <th>Applications</th>
                    <th className="admin-col-actions">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {directory.items.map((student) => (
                    <tr key={student.profile_id}>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{student.full_name}</strong>
                          <span>
                            {student.target_role || "Target role not specified"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{student.course || "Unspecified"}</strong>
                          <span>
                            {[
                              student.specialization,
                              student.graduation_year
                                ? `Class of ${student.graduation_year}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-progress-cell">
                          <div className="admin-progress-bar">
                            <div
                              className="admin-progress-fill"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.max(0, student.profile_completion_pct)
                                )}%`,
                              }}
                            />
                          </div>
                          <span>{student.profile_completion_pct}%</span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{student.skills_count} skills</strong>
                          <span>
                            {student.roadmap_tasks_total > 0
                              ? `Roadmap ${student.roadmap_progress_pct}% (${student.roadmap_tasks_completed}/${student.roadmap_tasks_total})`
                              : `${student.career_goals_count} goal${student.career_goals_count === 1 ? "" : "s"}`}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-student-cell">
                          <strong>
                            {student.resumes_count} resume
                            {student.resumes_count === 1 ? "" : "s"}
                          </strong>
                          <span>
                            {student.completed_mock_interviews} mock interview
                            {student.completed_mock_interviews === 1 ? "" : "s"}
                          </span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{student.applications_count} total</strong>
                          <span>
                            {student.offers_count} offer
                            {student.offers_count === 1 ? "" : "s"} ·{" "}
                            {student.interviews_stage_count} interview
                            {student.interviews_stage_count === 1 ? "" : "s"}
                          </span>
                        </div>
                      </td>
                      <td className="admin-col-actions">
                        <button
                          type="button"
                          className="admin-view-btn"
                          onClick={() => openDetailDrawer(student.profile_id)}
                        >
                          <Eye size={14} />
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {directory.total_pages > 1 && (
              <nav className="admin-pagination" aria-label="Student directory pagination">
                <span className="admin-pagination-info">
                  Page {directory.page} of {directory.total_pages}
                </span>
                <div className="admin-pagination-actions">
                  <button
                    type="button"
                    className="admin-refresh-btn"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={directory.page <= 1 || loading}
                  >
                    <ChevronLeft size={14} />
                    Previous
                  </button>
                  <button
                    type="button"
                    className="admin-refresh-btn"
                    onClick={() =>
                      setPage((p) => Math.min(directory.total_pages, p + 1))
                    }
                    disabled={directory.page >= directory.total_pages || loading}
                  >
                    Next
                    <ChevronRight size={14} />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </section>

      {/* Student Detail Drawer */}
      {selectedProfileId && (
        <div
          className="admin-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Student readiness details"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeDetailDrawer();
            }
          }}
        >
          <aside className="admin-drawer">
            <div className="admin-drawer-header">
              <div>
                <span className="editorial-eyebrow">STUDENT READINESS RECORD</span>
                <h2>
                  {detailData?.summary?.full_name || "Loading student..."}
                </h2>
              </div>
              <button
                type="button"
                className="admin-collapse-btn"
                onClick={closeDetailDrawer}
                aria-label="Close student details"
              >
                <X size={16} />
              </button>
            </div>

            <div className="admin-drawer-body">
              {detailLoading ? (
                <div className="admin-skeleton-stack" aria-busy="true">
                  <div className="admin-panel-skeleton" />
                  <div className="admin-panel-skeleton" />
                  <div className="admin-panel-skeleton" />
                </div>
              ) : detailError ? (
                <div className="admin-alert is-error" role="alert">
                  <div className="admin-alert-body">
                    <AlertCircle size={16} />
                    <span>{detailError}</span>
                  </div>
                  <button
                    type="button"
                    className="admin-refresh-btn"
                    onClick={() => setDetailReloadNonce((n) => n + 1)}
                  >
                    Retry
                  </button>
                </div>
              ) : detailData ? (
                <>
                  {/* Academic Profile Summary */}
                  <section className="admin-detail-section">
                    <h3>
                      <GraduationCap size={15} /> Academic &amp; Career Profile
                    </h3>
                    <dl className="admin-detail-meta">
                      <div>
                        <dt>Course</dt>
                        <dd>{detailData.summary.course || "Not specified"}</dd>
                      </div>
                      <div>
                        <dt>Specialization</dt>
                        <dd>
                          {detailData.summary.specialization || "Not specified"}
                        </dd>
                      </div>
                      <div>
                        <dt>Graduation Year</dt>
                        <dd>
                          {detailData.summary.graduation_year
                            ? `Class of ${detailData.summary.graduation_year}`
                            : "Not specified"}
                        </dd>
                      </div>
                      <div>
                        <dt>Target Role</dt>
                        <dd>
                          {detailData.summary.target_role || "Not specified"}
                        </dd>
                      </div>
                      <div>
                        <dt>Profile Completion</dt>
                        <dd>{detailData.summary.profile_completion_pct}%</dd>
                      </div>
                      <div>
                        <dt>Joined</dt>
                        <dd>{formatDate(detailData.summary.created_at)}</dd>
                      </div>
                    </dl>

                    {detailData.interests.length > 0 && (
                      <div className="admin-detail-subblock">
                        <span className="admin-sub-label">Areas of Interest</span>
                        <div className="admin-chip-list">
                          {detailData.interests.map((item) => (
                            <span key={item} className="admin-chip">
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* Skills */}
                  <section className="admin-detail-section">
                    <h3>
                      <Sparkles size={15} /> Skills ({detailData.skills.length})
                    </h3>
                    {detailData.skills.length === 0 ? (
                      <p className="admin-detail-empty">No skills recorded yet.</p>
                    ) : (
                      <div className="admin-chip-list">
                        {detailData.skills.map((skill, index) => (
                          <span
                            key={`${skill.skill_name}-${index}`}
                            className="admin-chip is-skill"
                          >
                            <strong>{skill.skill_name}</strong>
                            <em>
                              {skill.category} · {skill.proficiency}
                            </em>
                          </span>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Career Goals & Roadmap */}
                  <section className="admin-detail-section">
                    <h3>
                      <Compass size={15} /> Career Goals &amp; Roadmap (
                      {detailData.career_goals.length})
                    </h3>
                    {detailData.career_goals.length === 0 ? (
                      <p className="admin-detail-empty">
                        No career goals recorded yet.
                      </p>
                    ) : (
                      <div className="admin-detail-list">
                        {detailData.career_goals.map((goal) => (
                          <div key={goal.id} className="admin-detail-item">
                            <div className="admin-detail-item-top">
                              <strong>{goal.target_role}</strong>
                              <span className="admin-pill">{goal.status}</span>
                            </div>
                            <p className="admin-detail-item-sub">
                              {[
                                goal.industry,
                                `Priority: ${goal.priority}`,
                                goal.target_date
                                  ? `Target: ${formatDate(goal.target_date)}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                            <p className="admin-detail-item-meta">
                              Roadmap progress: {goal.progress_pct}% (
                              {goal.tasks_completed}/{goal.tasks_total} tasks
                              completed)
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Resumes */}
                  <section className="admin-detail-section">
                    <h3>
                      <FileText size={15} /> Resumes ({detailData.resumes.length}
                      )
                    </h3>
                    {resumeActionError && (
                      <div className="admin-alert is-error" role="alert">
                        <div className="admin-alert-body">
                          <AlertCircle size={15} />
                          <span>{resumeActionError}</span>
                        </div>
                      </div>
                    )}
                    {detailData.resumes.length === 0 ? (
                      <p className="admin-detail-empty">
                        No uploaded or saved resumes on file yet.
                      </p>
                    ) : (
                      <div className="admin-detail-list">
                        {detailData.resumes.map((resume) => {
                          const resumeKey = `${resume.record_kind}-${resume.id}`;
                          const isUploaded = resume.record_kind === "uploaded_pdf";
                          const dateValue = resume.updated_at || resume.created_at;
                          const typeLabel = isUploaded
                            ? "Uploaded PDF"
                            : `Builder · ${resume.template || "classic"}`;
                          return (
                            <div key={resumeKey} className="admin-detail-item">
                              <div className="admin-detail-item-top">
                                <strong>{resume.title}</strong>
                                <span className="admin-pill">{typeLabel}</span>
                              </div>
                              <p className="admin-detail-item-sub">
                                {[
                                  dateValue
                                    ? `${isUploaded ? "Uploaded" : "Updated"} ${formatDate(dateValue)}`
                                    : null,
                                  resume.target_role
                                    ? `Target: ${resume.target_role}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                              </p>
                              <div className="admin-resume-actions">
                                {resume.has_pdf ? (
                                  <>
                                    <button
                                      type="button"
                                      className="admin-view-btn"
                                      onClick={() => setActivePdfResume(resume)}
                                    >
                                      <Eye size={13} />
                                      View Resume
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-refresh-btn admin-resume-dl-btn"
                                      onClick={() =>
                                        handleDirectResumeDownload(resume)
                                      }
                                      disabled={
                                        downloadingResumeKey === resumeKey
                                      }
                                    >
                                      <Download size={13} />
                                      {downloadingResumeKey === resumeKey
                                        ? "Downloading..."
                                        : "Download"}
                                    </button>
                                  </>
                                ) : (
                                  <span className="admin-detail-empty">
                                    PDF file unavailable in private storage
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Applications */}
                  <section className="admin-detail-section">
                    <h3>
                      <Briefcase size={15} /> Applications (
                      {detailData.applications.length})
                    </h3>
                    {detailData.applications.length === 0 ? (
                      <p className="admin-detail-empty">
                        No tracked applications yet.
                      </p>
                    ) : (
                      <div className="admin-detail-list">
                        {detailData.applications.map((app) => (
                          <div key={app.id} className="admin-detail-item">
                            <div className="admin-detail-item-top">
                              <strong>{app.title}</strong>
                              <span className="admin-pill">{app.status}</span>
                            </div>
                            <p className="admin-detail-item-sub">
                              {[
                                app.company,
                                app.opportunity_type,
                                app.applied_date
                                  ? `Applied ${formatDate(app.applied_date)}`
                                  : null,
                                app.deadline_date
                                  ? `Deadline ${formatDate(app.deadline_date)}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Mock Interviews */}
                  <section className="admin-detail-section">
                    <h3>
                      <Mic size={15} /> Mock Interviews (
                      {detailData.mock_interviews.length})
                    </h3>
                    {detailData.mock_interviews.length === 0 ? (
                      <p className="admin-detail-empty">
                        No mock interview sessions recorded yet.
                      </p>
                    ) : (
                      <div className="admin-detail-list">
                        {detailData.mock_interviews.map((session) => (
                          <div key={session.id} className="admin-detail-item">
                            <div className="admin-detail-item-top">
                              <strong>{session.target_role}</strong>
                              <span className="admin-pill">
                                {session.status}
                              </span>
                            </div>
                            <p className="admin-detail-item-sub">
                              {session.interview_type} · {session.difficulty} ·{" "}
                              {session.persona}
                            </p>
                            <p className="admin-detail-item-meta">
                              {session.answered_questions}/
                              {session.total_questions} questions answered ·{" "}
                              {formatDate(session.created_at)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Achievements */}
                  <section className="admin-detail-section">
                    <h3>
                      <Award size={15} /> Achievements (
                      {detailData.achievements.length})
                    </h3>
                    {detailData.achievements.length === 0 ? (
                      <p className="admin-detail-empty">
                        No achievements unlocked yet.
                      </p>
                    ) : (
                      <div className="admin-chip-list">
                        {detailData.achievements.map((ach, idx) => (
                          <span
                            key={`${ach.achievement_key}-${idx}`}
                            className="admin-chip is-skill"
                          >
                            <strong>
                              {formatAchievementKey(ach.achievement_key)}
                            </strong>
                            <em>
                              {ach.category} · {formatDate(ach.unlocked_at)}
                            </em>
                          </span>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              ) : null}
            </div>
          </aside>
        </div>
      )}

      {/* Embedded Resume PDF Viewer Modal */}
      {selectedProfileId && activePdfResume && (
        <AdminResumePdfModal
          profileId={selectedProfileId}
          studentName={detailData?.summary?.full_name || "Student"}
          resume={activePdfResume}
          onClose={() => setActivePdfResume(null)}
        />
      )}
    </div>
  );
}
