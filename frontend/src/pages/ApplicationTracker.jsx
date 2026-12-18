import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Compass,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import {
  AnimatedCounter,
  InteractiveBarChart,
  RevealSection,
  SpotlightCard,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import {
  createApplication,
  deleteApplication,
  getMyApplications,
  updateApplication,
} from "../services/api";
import "../styles/applicationTracker.css";

const APPLICATION_STATUSES = [
  "Saved",
  "Applied",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
];

const INITIAL_MANUAL_FORM = {
  title: "",
  company: "",
  location: "",
  opportunity_type: "Full-Time",
  status: "Applied",
  applied_date: "",
  deadline_date: "",
  source_url: "",
  notes: "",
};

function isSafeHttpUrl(url) {
  if (!url || typeof url !== "string") return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isInternshipApplication(app) {
  const typeText = (app.opportunity_type || "").toLowerCase();
  const titleText = (app.title || "").toLowerCase();
  return typeText.includes("intern") || titleText.includes("intern");
}

function getStatusClass(statusValue) {
  switch (statusValue) {
    case "Saved":
      return "is-saved";
    case "Applied":
      return "is-applied";
    case "Interview":
      return "is-interview";
    case "Offer":
      return "is-offer";
    case "Rejected":
      return "is-rejected";
    case "Withdrawn":
      return "is-withdrawn";
    default:
      return "is-saved";
  }
}

function ApplicationTracker() {
  const { session } = useAuth();
  const accessToken = session?.access_token ?? null;

  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Search & filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Manual create modal/drawer state
  const [showAddForm, setShowAddForm] = useState(false);
  const [manualForm, setManualForm] = useState(INITIAL_MANUAL_FORM);
  const [manualError, setManualError] = useState("");
  const [submittingManual, setSubmittingManual] = useState(false);

  // Per-card edit & delete states
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({
    applied_date: "",
    deadline_date: "",
    notes: "",
  });
  const [busyId, setBusyId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function fetchApplications() {
      setLoading(true);
      setError("");
      try {
        const data = await getMyApplications({
          accessToken,
          signal: controller.signal,
        });
        if (!cancelled) {
          setApplications(data);
        }
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setError(err.message || "Failed to load your applications.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchApplications();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  async function refreshApplications() {
    try {
      const fresh = await getMyApplications({ accessToken });
      setApplications(fresh);
    } catch (err) {
      setError(err.message || "Unable to refresh applications.");
    }
  }

  async function handleStatusChange(appId, nextStatus) {
    setBusyId(appId);
    setError("");
    setStatusMessage("");
    try {
      const payload = { status: nextStatus };
      await updateApplication(appId, payload, { accessToken });
      await refreshApplications();
      setStatusMessage(`Application status updated to ${nextStatus}.`);
    } catch (err) {
      setError(err.message || "Unable to update application status.");
    } finally {
      setBusyId(null);
    }
  }

  function startEditing(app) {
    setEditingId(app.id);
    setConfirmDeleteId(null);
    setEditDraft({
      applied_date: app.applied_date || "",
      deadline_date: app.deadline_date || "",
      notes: app.notes || "",
    });
  }

  async function handleSaveDetails(appId) {
    setBusyId(appId);
    setError("");
    setStatusMessage("");
    try {
      await updateApplication(
        appId,
        {
          applied_date: editDraft.applied_date || null,
          deadline_date: editDraft.deadline_date || null,
          notes: editDraft.notes.trim() || null,
        },
        { accessToken }
      );
      setEditingId(null);
      await refreshApplications();
      setStatusMessage("Application details updated.");
    } catch (err) {
      setError(err.message || "Unable to save application details.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(appId) {
    setBusyId(appId);
    setError("");
    setStatusMessage("");
    try {
      await deleteApplication(appId, { accessToken });
      setConfirmDeleteId(null);
      if (editingId === appId) setEditingId(null);
      await refreshApplications();
      setStatusMessage("Application deleted.");
    } catch (err) {
      setError(err.message || "Unable to delete application.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateManual(event) {
    event.preventDefault();
    setManualError("");

    if (manualForm.title.trim().length < 2) {
      setManualError("Please enter a job or internship title (at least 2 characters).");
      return;
    }

    if (manualForm.source_url.trim() && !isSafeHttpUrl(manualForm.source_url)) {
      setManualError("Listing URL must start with http:// or https://.");
      return;
    }

    setSubmittingManual(true);
    setError("");
    setStatusMessage("");
    try {
      await createApplication(
        {
          source: "Manual",
          title: manualForm.title.trim(),
          company: manualForm.company.trim() || null,
          location: manualForm.location.trim() || null,
          opportunity_type: manualForm.opportunity_type || null,
          status: manualForm.status,
          applied_date: manualForm.applied_date || null,
          deadline_date: manualForm.deadline_date || null,
          source_url: manualForm.source_url.trim() || null,
          notes: manualForm.notes.trim() || null,
        },
        { accessToken }
      );
      setManualForm(INITIAL_MANUAL_FORM);
      setShowAddForm(false);
      await refreshApplications();
      setStatusMessage("Application added to your tracker.");
    } catch (err) {
      setManualError(err.message || "Unable to add application.");
    } finally {
      setSubmittingManual(false);
    }
  }

  // Real summary statistics derived directly from Supabase-backed records
  const stats = useMemo(() => {
    let saved = 0;
    let inProgress = 0;
    let interviews = 0;
    let offers = 0;

    for (const app of applications) {
      if (app.status === "Saved") saved += 1;
      else if (app.status === "Applied") inProgress += 1;
      else if (app.status === "Interview") interviews += 1;
      else if (app.status === "Offer") offers += 1;
    }

    return {
      total: applications.length,
      saved,
      inProgress,
      interviews,
      offers,
    };
  }, [applications]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "All" ||
    categoryFilter !== "All";

  const filteredApplications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== "All" && app.status !== statusFilter) {
        return false;
      }

      const isIntern = isInternshipApplication(app);
      if (categoryFilter === "Internships" && !isIntern) {
        return false;
      }
      if (categoryFilter === "Jobs" && isIntern) {
        return false;
      }

      if (query) {
        const haystack = `${app.title || ""} ${app.company || ""}`.toLowerCase();
        if (!haystack.includes(query)) {
          return false;
        }
      }

      return true;
    });
  }, [applications, searchQuery, statusFilter, categoryFilter]);

  function handleResetFilters() {
    setSearchQuery("");
    setStatusFilter("All");
    setCategoryFilter("All");
  }

  return (
    <div className="at-page">
      {/* Hero Header */}
      <header className="at-hero">
        <div className="at-hero-copy">
          <p className="at-eyebrow">
            <ClipboardList size={14} aria-hidden="true" />
            MY ACTIVITY
          </p>
          <h1>Application Tracker</h1>
          <p className="at-hero-subtitle">
            Track saved opportunities from Career Explorer and manage your job
            and internship applications in one organized place.
          </p>
        </div>

        <div className="at-hero-actions">
          <Link to="/career-explorer" className="at-btn at-btn-secondary">
            <Compass size={15} aria-hidden="true" />
            Explore Opportunities
          </Link>
          <button
            type="button"
            className="at-btn at-btn-primary"
            onClick={() => {
              setManualError("");
              setShowAddForm((prev) => !prev);
            }}
          >
            {showAddForm ? <X size={15} /> : <Plus size={15} />}
            {showAddForm ? "Close Form" : "Add Application"}
          </button>
        </div>
      </header>

      {/* Summary Cards */}
      <section className="at-stats-grid" aria-label="Application summary">
        <SpotlightCard interactive className="at-stat-card cm-stagger" style={{ "--stagger-index": 0 }}>
          <span className="at-stat-icon is-lavender">
            <ClipboardList size={18} aria-hidden="true" />
          </span>
          <div>
            <p>Total Applications</p>
            <strong>
              {loading ? "…" : <AnimatedCounter value={stats.total} />}
            </strong>
          </div>
        </SpotlightCard>

        <SpotlightCard interactive className="at-stat-card cm-stagger" style={{ "--stagger-index": 1 }}>
          <span className="at-stat-icon is-blue">
            <Bookmark size={18} aria-hidden="true" />
          </span>
          <div>
            <p>Saved</p>
            <strong>
              {loading ? "…" : <AnimatedCounter value={stats.saved} />}
            </strong>
          </div>
        </SpotlightCard>

        <SpotlightCard interactive className="at-stat-card cm-stagger" style={{ "--stagger-index": 2 }}>
          <span className="at-stat-icon is-indigo">
            <Clock size={18} aria-hidden="true" />
          </span>
          <div>
            <p>In Progress</p>
            <strong>
              {loading ? "…" : <AnimatedCounter value={stats.inProgress} />}
            </strong>
          </div>
        </SpotlightCard>

        <SpotlightCard interactive className="at-stat-card cm-stagger" style={{ "--stagger-index": 3 }}>
          <span className="at-stat-icon is-amber">
            <Sparkles size={18} aria-hidden="true" />
          </span>
          <div>
            <p>Interviews</p>
            <strong>
              {loading ? "…" : <AnimatedCounter value={stats.interviews} />}
            </strong>
          </div>
        </SpotlightCard>

        <SpotlightCard interactive className="at-stat-card cm-stagger" style={{ "--stagger-index": 4 }}>
          <span className="at-stat-icon is-emerald">
            <Trophy size={18} aria-hidden="true" />
          </span>
          <div>
            <p>Offers</p>
            <strong>
              {loading ? "…" : <AnimatedCounter value={stats.offers} />}
            </strong>
          </div>
        </SpotlightCard>
      </section>

      {!loading && applications.length > 0 && (
        <RevealSection>
          <SpotlightCard className="cm-inline-analytics-card">
            <div className="cm-inline-analytics-head">
              <div>
                <p className="eyebrow">PIPELINE VISUALIZATION</p>
                <h3>Application Funnel</h3>
              </div>
              <span className="cm-inline-analytics-count">
                {applications.length} tracked
              </span>
            </div>
            <InteractiveBarChart
              orientation="horizontal"
              data={[
                { label: "Saved", value: stats.saved, tone: "neutral" },
                { label: "Applied", value: stats.inProgress, tone: "blue" },
                { label: "Interview", value: stats.interviews, tone: "amber" },
                { label: "Offer", value: stats.offers, tone: "emerald" },
                {
                  label: "Rejected",
                  value: applications.filter((a) => a.status === "Rejected").length,
                  tone: "rose",
                },
              ].filter((d) => d.value > 0)}
            />
          </SpotlightCard>
        </RevealSection>
      )}

      {/* Manual Add Application Form */}
      {showAddForm && (
        <section className="at-card at-manual-form-card" aria-label="Add manual application">
          <div className="at-form-header">
            <h2>Add Application Manually</h2>
            <p>Log an external job or internship application you found outside Career Explorer.</p>
          </div>

          {manualError && (
            <div className="at-alert at-alert-error" role="alert">
              <AlertCircle size={16} />
              <span>{manualError}</span>
            </div>
          )}

          <form className="at-manual-form" onSubmit={handleCreateManual}>
            <div className="at-form-grid">
              <div className="at-field">
                <label htmlFor="at-title">
                  Job / Internship Title <span className="at-required">*</span>
                </label>
                <input
                  id="at-title"
                  type="text"
                  value={manualForm.title}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="e.g., Backend Developer Intern"
                  required
                />
              </div>

              <div className="at-field">
                <label htmlFor="at-company">Company</label>
                <input
                  id="at-company"
                  type="text"
                  value={manualForm.company}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, company: e.target.value }))
                  }
                  placeholder="Company name"
                />
              </div>

              <div className="at-field">
                <label htmlFor="at-location">Location</label>
                <input
                  id="at-location"
                  type="text"
                  value={manualForm.location}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, location: e.target.value }))
                  }
                  placeholder="e.g., Bengaluru / Remote"
                />
              </div>

              <div className="at-field">
                <label htmlFor="at-opp-type">Opportunity Type</label>
                <select
                  id="at-opp-type"
                  value={manualForm.opportunity_type}
                  onChange={(e) =>
                    setManualForm((prev) => ({
                      ...prev,
                      opportunity_type: e.target.value,
                    }))
                  }
                >
                  <option value="Full-Time">Full-Time</option>
                  <option value="Internship">Internship</option>
                  <option value="Part-Time">Part-Time</option>
                  <option value="Work From Home">Work From Home</option>
                </select>
              </div>

              <div className="at-field">
                <label htmlFor="at-status">Status</label>
                <select
                  id="at-status"
                  value={manualForm.status}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, status: e.target.value }))
                  }
                >
                  {APPLICATION_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="at-field">
                <label htmlFor="at-applied-date">Applied Date</label>
                <input
                  id="at-applied-date"
                  type="date"
                  value={manualForm.applied_date}
                  onChange={(e) =>
                    setManualForm((prev) => ({
                      ...prev,
                      applied_date: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="at-field">
                <label htmlFor="at-deadline-date">Deadline Date</label>
                <input
                  id="at-deadline-date"
                  type="date"
                  value={manualForm.deadline_date}
                  onChange={(e) =>
                    setManualForm((prev) => ({
                      ...prev,
                      deadline_date: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="at-field">
                <label htmlFor="at-url">Original Listing URL</label>
                <input
                  id="at-url"
                  type="url"
                  value={manualForm.source_url}
                  onChange={(e) =>
                    setManualForm((prev) => ({
                      ...prev,
                      source_url: e.target.value,
                    }))
                  }
                  placeholder="https://company.com/careers/role"
                />
              </div>
            </div>

            <div className="at-field">
              <label htmlFor="at-notes">Notes</label>
              <textarea
                id="at-notes"
                rows="2"
                value={manualForm.notes}
                onChange={(e) =>
                  setManualForm((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Referral info, interview prep notes, or key reminders..."
              />
            </div>

            <div className="at-form-actions">
              <button
                type="submit"
                className="at-btn at-btn-primary"
                disabled={submittingManual}
              >
                {submittingManual ? (
                  <>
                    <Loader2 size={15} className="at-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save size={15} />
                    Save Application
                  </>
                )}
              </button>
              <button
                type="button"
                className="at-btn at-btn-secondary"
                onClick={() => setShowAddForm(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Alerts */}
      {error && (
        <div className="at-alert at-alert-error" role="alert">
          <div className="at-alert-body">
            <AlertCircle size={17} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="at-btn at-btn-secondary at-btn-sm"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw size={14} />
            Retry
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="at-alert at-alert-success" role="status">
          <div className="at-alert-body">
            <CheckCircle2 size={17} />
            <span>{statusMessage}</span>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <section className="at-card at-controls-card" aria-label="Filter applications">
        <div className="at-controls-row">
          <div className="at-search-wrap">
            <label htmlFor="at-search-input" className="at-sr-only">
              Search applications by job title or company
            </label>
            <Search size={16} className="at-search-icon" aria-hidden="true" />
            <input
              id="at-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by job title or company..."
            />
          </div>

          <div className="at-filter-selects">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All Statuses</option>
              {APPLICATION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by Jobs or Internships"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="All">Jobs &amp; Internships</option>
              <option value="Jobs">Jobs</option>
              <option value="Internships">Internships</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                className="at-btn at-btn-secondary at-btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={14} />
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Application List */}
      {loading ? (
        <div className="at-list" role="status" aria-label="Loading applications">
          {[1, 2, 3].map((slot) => (
            <div className="at-skeleton-card" key={slot} aria-hidden="true">
              <div className="at-skel-line is-lg" />
              <div className="at-skel-line is-sm" />
              <div className="at-skel-line is-md" />
            </div>
          ))}
        </div>
      ) : filteredApplications.length === 0 ? (
        <section className="at-empty-card">
          <span className="at-empty-icon">
            <Briefcase size={26} aria-hidden="true" />
          </span>
          <h2>
            {applications.length === 0
              ? "No Applications Tracked Yet"
              : "No Applications Match Your Filters"}
          </h2>
          <p>
            {applications.length === 0
              ? "Save jobs or internships from Career Explorer, or add an application manually to track your progress."
              : "Try adjusting your search keywords or resetting the status and category filters."}
          </p>
          <div className="at-empty-actions">
            {applications.length === 0 ? (
              <>
                <Link to="/career-explorer" className="at-btn at-btn-primary">
                  <Compass size={15} />
                  Browse Career Explorer
                </Link>
                <button
                  type="button"
                  className="at-btn at-btn-secondary"
                  onClick={() => setShowAddForm(true)}
                >
                  <Plus size={15} />
                  Add Manually
                </button>
              </>
            ) : (
              <button
                type="button"
                className="at-btn at-btn-secondary"
                onClick={handleResetFilters}
              >
                <RotateCcw size={14} />
                Reset Filters
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="at-list" aria-label="Tracked applications">
          {filteredApplications.map((app) => {
            const isBusy = busyId === app.id;
            const isEditing = editingId === app.id;
            const safeUrl = isSafeHttpUrl(app.source_url) ? app.source_url : null;

            return (
              <article className="at-app-card" key={app.id}>
                <div className="at-app-top">
                  <div className="at-app-heading">
                    <div className="at-app-title-row">
                      <h3>{app.title}</h3>
                      <span
                        className={`at-status-badge ${getStatusClass(app.status)}`}
                      >
                        {app.status}
                      </span>
                    </div>
                    {app.company && (
                      <p className="at-company-line">
                        <Building2 size={14} aria-hidden="true" />
                        <span>{app.company}</span>
                      </p>
                    )}
                  </div>

                  <div className="at-status-picker">
                    <label htmlFor={`status-${app.id}`} className="at-sr-only">
                      Application status for {app.title}
                    </label>
                    <select
                      id={`status-${app.id}`}
                      value={app.status}
                      disabled={isBusy}
                      onChange={(e) => handleStatusChange(app.id, e.target.value)}
                    >
                      {APPLICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="at-meta-row">
                  {app.location && (
                    <span className="at-meta-item">
                      <MapPin size={14} aria-hidden="true" />
                      {app.location}
                    </span>
                  )}
                  {app.opportunity_type && (
                    <span className="at-pill is-lavender">
                      {app.opportunity_type}
                    </span>
                  )}
                  {app.applied_date && (
                    <span className="at-meta-item">
                      <Calendar size={14} aria-hidden="true" />
                      Applied: {app.applied_date}
                    </span>
                  )}
                  {app.deadline_date && (
                    <span className="at-meta-item">
                      <Clock size={14} aria-hidden="true" />
                      Deadline: {app.deadline_date}
                    </span>
                  )}
                  {app.source && (
                    <span className="at-meta-item">
                      <Globe size={13} aria-hidden="true" />
                      Source: {app.source}
                    </span>
                  )}
                </div>

                {app.notes && !isEditing && (
                  <div className="at-notes-preview">
                    <MessageSquare size={14} aria-hidden="true" />
                    <p>{app.notes}</p>
                  </div>
                )}

                {isEditing && (
                  <div className="at-edit-panel">
                    <div className="at-form-grid">
                      <div className="at-field">
                        <label htmlFor={`applied-${app.id}`}>Applied Date</label>
                        <input
                          id={`applied-${app.id}`}
                          type="date"
                          value={editDraft.applied_date}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              applied_date: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="at-field">
                        <label htmlFor={`deadline-${app.id}`}>Deadline Date</label>
                        <input
                          id={`deadline-${app.id}`}
                          type="date"
                          value={editDraft.deadline_date}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              deadline_date: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                    <div className="at-field">
                      <label htmlFor={`notes-${app.id}`}>Notes</label>
                      <textarea
                        id={`notes-${app.id}`}
                        rows="2"
                        value={editDraft.notes}
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            notes: e.target.value,
                          }))
                        }
                        placeholder="Add interview dates, follow-up reminders, or prep notes..."
                      />
                    </div>
                    <div className="at-edit-actions">
                      <button
                        type="button"
                        className="at-btn at-btn-primary at-btn-sm"
                        disabled={isBusy}
                        onClick={() => handleSaveDetails(app.id)}
                      >
                        {isBusy ? (
                          <Loader2 size={14} className="at-spin" />
                        ) : (
                          <Save size={14} />
                        )}
                        Save Changes
                      </button>
                      <button
                        type="button"
                        className="at-btn at-btn-secondary at-btn-sm"
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="at-card-footer">
                  <div className="at-card-actions-left">
                    <button
                      type="button"
                      className="at-btn at-btn-soft at-btn-sm"
                      onClick={() =>
                        isEditing ? setEditingId(null) : startEditing(app)
                      }
                    >
                      <MessageSquare size={14} aria-hidden="true" />
                      {isEditing ? "Close Editor" : "Notes & Dates"}
                    </button>

                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="at-btn at-btn-secondary at-btn-sm"
                      >
                        <span>Original Listing</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="at-card-actions-right">
                    {confirmDeleteId === app.id ? (
                      <>
                        <button
                          type="button"
                          className="at-btn at-btn-danger at-btn-sm"
                          disabled={isBusy}
                          onClick={() => handleDelete(app.id)}
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          className="at-btn at-btn-secondary at-btn-sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="at-btn at-btn-danger-ghost at-btn-sm"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(app.id)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

export default ApplicationTracker;
