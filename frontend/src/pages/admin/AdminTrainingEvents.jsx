import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  GraduationCap,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import {
  createAdminTrainingEvent,
  decideAdminEventRegistration,
  exportAdminTrainingAttendanceCsv,
  getAdminEventRegistrations,
  getAdminStudentDetail,
  getAdminTrainingDashboard,
  getAdminTrainingEvents,
  getAdminTrainingReports,
  markAdminEventAttendance,
  updateAdminTrainingEvent,
  updateAdminTrainingEventStatus,
} from "../../services/api";

const EVENT_CATEGORIES = [
  "Workshop",
  "Technical Training",
  "Seminar",
  "Webinar",
  "Placement Training",
  "Career Guidance",
  "Other",
];

const EVENT_STATUSES = ["All", "Draft", "Published", "Completed", "Cancelled"];

const EMPTY_EVENT_FORM = {
  title: "",
  description: "",
  category: "Workshop",
  speaker: "",
  event_date: "",
  start_time: "10:00",
  end_time: "12:00",
  venue_or_link: "",
  is_online: false,
  max_capacity: 100,
  registration_deadline: "",
  requires_approval: false,
  target_all_students: true,
  target_courses_text: "",
  status: "Published",
};

function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parseCsvList(raw) {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function AdminTrainingEvents() {
  const [activeTab, setActiveTab] = useState("events"); // "events" | "registrations" | "reports"
  const [statusFilter, setStatusFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");

  // Core data
  const [dashboard, setDashboard] = useState({
    total_events: 0,
    upcoming_events: 0,
    completed_events: 0,
    total_registrations: 0,
    total_present: 0,
    total_absent: 0,
    attendance_rate_pct: 0,
  });
  const [events, setEvents] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  // Registrations & Attendance workspace
  const [selectedEventId, setSelectedEventId] = useState("");
  const [regSearchInput, setRegSearchInput] = useState("");
  const [appliedRegSearch, setAppliedRegSearch] = useState("");
  const [regStatusFilter, setRegStatusFilter] = useState("All");
  const [attStatusFilter, setAttStatusFilter] = useState("All");
  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState("");
  const [regNonce, setRegNonce] = useState(0);
  const [busyRegId, setBusyRegId] = useState("");
  const [busyEventStatusId, setBusyEventStatusId] = useState("");
  const [exportingCsv, setExportingCsv] = useState(false);

  // Event create/edit modal
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState("");
  const [eventForm, setEventForm] = useState(EMPTY_EVENT_FORM);
  const [eventSaving, setEventSaving] = useState(false);
  const [eventFormError, setEventFormError] = useState("");

  // Student profile quick drawer
  const [drawerProfileId, setDrawerProfileId] = useState("");
  const [drawerDetail, setDrawerDetail] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerError, setDrawerError] = useState("");

  // Load dashboard, events, reports
  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadCore() {
      setLoading(true);
      setError("");
      try {
        const [dashRes, evRes, repRes] = await Promise.all([
          getAdminTrainingDashboard({ signal: controller.signal }),
          getAdminTrainingEvents(
            { status: statusFilter, category: categoryFilter },
            { signal: controller.signal }
          ),
          getAdminTrainingReports({ signal: controller.signal }),
        ]);
        if (!isActive) return;
        setDashboard(
          dashRes || {
            total_events: 0,
            upcoming_events: 0,
            completed_events: 0,
            total_registrations: 0,
            total_present: 0,
            total_absent: 0,
            attendance_rate_pct: 0,
          }
        );
        setEvents(evRes);
        setReports(repRes);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(
          err?.message || "Failed to load Training & Event Management data."
        );
      } finally {
        if (isActive) setLoading(false);
      }
    }

    loadCore();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [statusFilter, categoryFilter, reloadNonce]);

  // Load selected event registrations
  useEffect(() => {
    if (!selectedEventId) return;
    const controller = new AbortController();
    let isActive = true;

    async function loadRegs() {
      setRegLoading(true);
      setRegError("");
      try {
        const list = await getAdminEventRegistrations(
          selectedEventId,
          {
            search: appliedRegSearch || undefined,
            registration_status: regStatusFilter,
            attendance_status: attStatusFilter,
          },
          { signal: controller.signal }
        );
        if (!isActive) return;
        setRegistrations(list);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setRegError(err?.message || "Failed to load event registrations.");
      } finally {
        if (isActive) setRegLoading(false);
      }
    }

    loadRegs();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [
    selectedEventId,
    appliedRegSearch,
    regStatusFilter,
    attStatusFilter,
    regNonce,
  ]);

  // Load student profile drawer
  useEffect(() => {
    if (!drawerProfileId) return;
    const controller = new AbortController();
    let isActive = true;

    async function loadStudent() {
      setDrawerLoading(true);
      setDrawerError("");
      try {
        const detail = await getAdminStudentDetail(drawerProfileId, {
          signal: controller.signal,
        });
        if (!isActive) return;
        setDrawerDetail(detail || null);
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setDrawerError(err?.message || "Failed to load student profile.");
      } finally {
        if (isActive) setDrawerLoading(false);
      }
    }

    loadStudent();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [drawerProfileId]);

  const openCreateEvent = () => {
    setEditingEventId("");
    setEventForm(EMPTY_EVENT_FORM);
    setEventFormError("");
    setEventModalOpen(true);
  };

  const openEditEvent = (ev) => {
    setEditingEventId(ev.id);
    setEventForm({
      title: ev.title || "",
      description: ev.description || "",
      category: ev.category || "Workshop",
      speaker: ev.speaker || "",
      event_date: ev.event_date ? String(ev.event_date).slice(0, 10) : "",
      start_time: ev.start_time ? String(ev.start_time).slice(0, 5) : "10:00",
      end_time: ev.end_time ? String(ev.end_time).slice(0, 5) : "12:00",
      venue_or_link: ev.venue_or_link || "",
      is_online: Boolean(ev.is_online),
      max_capacity: Number(ev.max_capacity || 100),
      registration_deadline: ev.registration_deadline
        ? String(ev.registration_deadline).slice(0, 10)
        : "",
      requires_approval: Boolean(ev.requires_approval),
      target_all_students: Boolean(ev.target_all_students),
      target_courses_text: (ev.target_courses || []).join(", "),
      status: ev.status || "Published",
    });
    setEventFormError("");
    setEventModalOpen(true);
  };

  const handleSaveEvent = async (e) => {
    e.preventDefault();
    if (eventForm.title.trim().length < 2) {
      setEventFormError("Event title must be at least 2 characters.");
      return;
    }
    if (!eventForm.event_date) {
      setEventFormError("Please choose an event date.");
      return;
    }
    if (eventForm.end_time <= eventForm.start_time) {
      setEventFormError("End time must be after start time.");
      return;
    }

    setEventSaving(true);
    setEventFormError("");
    try {
      const payload = {
        title: eventForm.title.trim(),
        description: eventForm.description.trim() || null,
        category: eventForm.category,
        speaker: eventForm.speaker.trim() || null,
        event_date: eventForm.event_date,
        start_time: `${eventForm.start_time}:00`,
        end_time: `${eventForm.end_time}:00`,
        venue_or_link: eventForm.venue_or_link.trim() || null,
        is_online: Boolean(eventForm.is_online),
        max_capacity: Math.max(1, Number(eventForm.max_capacity || 100)),
        registration_deadline: eventForm.registration_deadline
          ? `${eventForm.registration_deadline}T23:59:59Z`
          : null,
        requires_approval: Boolean(eventForm.requires_approval),
        target_all_students: Boolean(eventForm.target_all_students),
        target_courses: eventForm.target_all_students
          ? []
          : parseCsvList(eventForm.target_courses_text),
        status: eventForm.status,
      };
      if (editingEventId) {
        await updateAdminTrainingEvent(editingEventId, payload);
      } else {
        await createAdminTrainingEvent(payload);
      }
      setEventModalOpen(false);
      setReloadNonce((n) => n + 1);
      if (selectedEventId && selectedEventId === editingEventId) {
        setRegNonce((n) => n + 1);
      }
    } catch (err) {
      setEventFormError(err?.message || "Failed to save training event.");
    } finally {
      setEventSaving(false);
    }
  };

  const handleStatusChange = async (eventId, nextStatus) => {
    setBusyEventStatusId(eventId);
    setError("");
    try {
      await updateAdminTrainingEventStatus(eventId, nextStatus);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err?.message || "Failed to update event status.");
    } finally {
      setBusyEventStatusId("");
    }
  };

  const openRegistrationsFor = useCallback((eventId) => {
    setSelectedEventId(eventId);
    setActiveTab("registrations");
  }, []);

  const handleRegistrationDecision = async (regId, decision) => {
    setBusyRegId(regId);
    setRegError("");
    try {
      await decideAdminEventRegistration(regId, decision);
      setRegNonce((n) => n + 1);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setRegError(err?.message || "Failed to update registration decision.");
    } finally {
      setBusyRegId("");
    }
  };

  const handleMarkAttendance = async (regId, statusVal) => {
    setBusyRegId(regId);
    setRegError("");
    try {
      await markAdminEventAttendance(regId, statusVal);
      setRegNonce((n) => n + 1);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setRegError(err?.message || "Failed to mark attendance.");
    } finally {
      setBusyRegId("");
    }
  };

  const handleExportCsv = async (eventId = null) => {
    setExportingCsv(true);
    setError("");
    try {
      const { blob, filename } = await exportAdminTrainingAttendanceCsv(eventId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err?.message || "Failed to export attendance CSV.");
    } finally {
      setExportingCsv(false);
    }
  };

  const selectedEvent = events.find((e) => e.id === selectedEventId) || null;
  const confirmedRegs = registrations.filter((r) =>
    ["Registered", "Approved"].includes(r.registration_status)
  );
  const presentCount = confirmedRegs.filter(
    (r) => r.attendance_status === "Present"
  ).length;
  const absentCount = confirmedRegs.filter(
    (r) => r.attendance_status === "Absent"
  ).length;

  return (
    <div className="admin-page">
      {/* Header */}
      <header className="admin-hero">
        <div>
          <span className="editorial-eyebrow">ADMINISTRATION · TRAINING</span>
          <h1>Training &amp; Event Management</h1>
          <p className="admin-page-subtitle">
            Create campus workshops and pre-placement trainings, manage student
            registrations, record attendance, and export participation reports.
          </p>
        </div>

        <div className="admin-hero-right">
          <button
            type="button"
            className="admin-primary-btn admin-btn-inline"
            onClick={openCreateEvent}
          >
            <Plus size={14} />
            Create Event
          </button>
          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => handleExportCsv(null)}
            disabled={exportingCsv}
          >
            <Download size={14} />
            {exportingCsv ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            className="admin-refresh-btn"
            onClick={() => {
              setReloadNonce((n) => n + 1);
              if (selectedEventId) setRegNonce((n) => n + 1);
            }}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "admin-spin" : ""} />
            Refresh
          </button>
        </div>
      </header>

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

      {/* Event Dashboard KPIs */}
      <section className="admin-kpi-grid admin-kpi-grid-4" aria-label="Training dashboard summary">
        {loading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="admin-kpi-skeleton" />
          ))
        ) : (
          <>
            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-lavender">
                <CalendarDays size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Total Events</p>
                <h2>{dashboard.total_events}</h2>
                <span>{dashboard.upcoming_events} upcoming published</span>
              </div>
            </article>

            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-blue">
                <CheckCircle2 size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Completed Events</p>
                <h2>{dashboard.completed_events}</h2>
                <span>Finished sessions</span>
              </div>
            </article>

            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-lavender">
                <Users size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Total Registrations</p>
                <h2>{dashboard.total_registrations}</h2>
                <span>Active &amp; pending seats</span>
              </div>
            </article>

            <article className="admin-kpi-card">
              <div className="admin-kpi-icon is-blue">
                <UserCheck size={18} />
              </div>
              <div className="admin-kpi-body">
                <p>Attendance Rate</p>
                <h2>{dashboard.attendance_rate_pct}%</h2>
                <span>
                  {dashboard.total_present} present · {dashboard.total_absent} absent
                </span>
              </div>
            </article>
          </>
        )}
      </section>

      {/* Module Tabs */}
      <div className="admin-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "events"}
          className={`admin-tab-btn ${activeTab === "events" ? "is-active" : ""}`}
          onClick={() => setActiveTab("events")}
        >
          <CalendarDays size={14} />
          Events ({events.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "registrations"}
          className={`admin-tab-btn ${activeTab === "registrations" ? "is-active" : ""}`}
          onClick={() => setActiveTab("registrations")}
        >
          <Users size={14} />
          Registrations &amp; Attendance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "reports"}
          className={`admin-tab-btn ${activeTab === "reports" ? "is-active" : ""}`}
          onClick={() => setActiveTab("reports")}
        >
          <BarChart3 size={14} />
          Attendance Reports ({reports.length})
        </button>
      </div>

      {/* TAB 1: EVENTS */}
      {activeTab === "events" && (
        <section className="admin-panel" aria-label="Manage training events">
          <div className="admin-panel-head">
            <div>
              <h2>Training &amp; Career Events</h2>
              <p>
                Draft, publish, edit, complete, or cancel events. Publishing an
                event automatically notifies eligible target students.
              </p>
            </div>
            <div className="admin-filter-controls">
              <select
                className="admin-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by event status"
              >
                {EVENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    Status: {st}
                  </option>
                ))}
              </select>
              <select
                className="admin-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by event category"
              >
                <option value="All">Category: All</option>
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="admin-skeleton-stack">
              <div className="admin-row-skeleton" />
              <div className="admin-row-skeleton" />
            </div>
          ) : events.length === 0 ? (
            <div className="admin-inline-empty">
              No training events found. Click &ldquo;Create Event&rdquo; to
              schedule a workshop, seminar, or placement training session.
            </div>
          ) : (
            <div className="admin-drive-list">
              {events.map((ev) => (
                <article key={ev.id} className="admin-drive-card">
                  <div className="admin-drive-top">
                    <div>
                      <div className="admin-drive-title-row">
                        <h3>{ev.title}</h3>
                        <span className="admin-pill">{ev.category}</span>
                        <span
                          className={`admin-status-badge is-${ev.status.toLowerCase()}`}
                        >
                          {ev.status}
                        </span>
                      </div>
                      <p className="admin-drive-company">
                        {formatDate(ev.event_date)} · {ev.start_time}–{ev.end_time}
                        {ev.speaker ? ` · Speaker: ${ev.speaker}` : ""}
                      </p>
                    </div>

                    <div className="admin-drive-actions">
                      <button
                        type="button"
                        className="admin-view-btn"
                        onClick={() => openRegistrationsFor(ev.id)}
                      >
                        <Users size={13} />
                        Registrations ({ev.active_registrations_count}/
                        {ev.max_capacity})
                      </button>
                      <button
                        type="button"
                        className="admin-refresh-btn admin-resume-dl-btn"
                        onClick={() => openEditEvent(ev)}
                      >
                        <Edit3 size={13} />
                        Edit
                      </button>
                    </div>
                  </div>

                  {ev.description && (
                    <p className="admin-drive-desc">{ev.description}</p>
                  )}

                  <div className="admin-drive-meta-row">
                    <span>
                      {ev.is_online ? <Video size={12} /> : <MapPin size={12} />}
                      {ev.venue_or_link || (ev.is_online ? "Online" : "Campus venue TBD")}
                    </span>
                    <span>
                      <Clock size={12} /> Deadline:{" "}
                      {ev.registration_deadline
                        ? formatDate(ev.registration_deadline)
                        : "Until event"}
                    </span>
                    <span>
                      Audience:{" "}
                      {ev.target_all_students || ev.target_courses.length === 0
                        ? "All students"
                        : ev.target_courses.join(", ")}
                    </span>
                    <span>
                      Approval: {ev.requires_approval ? "Required" : "Instant"}
                    </span>
                  </div>

                  <div className="admin-drive-footer">
                    <span className="admin-drive-stats">
                      Pending: <strong>{ev.pending_count}</strong> · Present:{" "}
                      <strong>{ev.present_count}</strong> · Absent:{" "}
                      <strong>{ev.absent_count}</strong> ({ev.attendance_rate_pct}%
                      attendance)
                    </span>

                    <div className="admin-drive-status-btns">
                      {ev.status !== "Published" && (
                        <button
                          type="button"
                          className="admin-ghost-btn"
                          disabled={busyEventStatusId === ev.id}
                          onClick={() => handleStatusChange(ev.id, "Published")}
                        >
                          Publish
                        </button>
                      )}
                      {ev.status !== "Completed" && (
                        <button
                          type="button"
                          className="admin-ghost-btn"
                          disabled={busyEventStatusId === ev.id}
                          onClick={() => handleStatusChange(ev.id, "Completed")}
                        >
                          Mark Completed
                        </button>
                      )}
                      {ev.status !== "Cancelled" && (
                        <button
                          type="button"
                          className="admin-ghost-btn is-danger"
                          disabled={busyEventStatusId === ev.id}
                          onClick={() => handleStatusChange(ev.id, "Cancelled")}
                        >
                          Cancel Event
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: REGISTRATIONS & ATTENDANCE */}
      {activeTab === "registrations" && (
        <section className="admin-panel" aria-label="Registration and attendance management">
          <div className="admin-panel-head">
            <div>
              <h2>Registration &amp; Attendance Management</h2>
              <p>
                Review registered students, approve or reject pending seats, and
                record timestamped Present/Absent attendance.
              </p>
            </div>
            {selectedEventId && (
              <button
                type="button"
                className="admin-refresh-btn"
                onClick={() => handleExportCsv(selectedEventId)}
                disabled={exportingCsv}
              >
                <Download size={14} />
                Export Event Attendance CSV
              </button>
            )}
          </div>

          <div className="admin-workspace-bar">
            <label className="admin-filter-field admin-drive-picker">
              <span>Select Event</span>
              <select
                className="admin-select"
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
              >
                <option value="">— Choose a training event —</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({formatDate(ev.event_date)} · {ev.status})
                  </option>
                ))}
              </select>
            </label>

            {selectedEvent && (
              <div className="admin-drive-stats">
                Seats:{" "}
                <strong>
                  {selectedEvent.active_registrations_count}/
                  {selectedEvent.max_capacity}
                </strong>{" "}
                · Present: <strong>{presentCount}</strong> · Absent:{" "}
                <strong>{absentCount}</strong>
              </div>
            )}
          </div>

          {selectedEventId && (
            <div className="admin-filter-controls">
              <form
                className="admin-search-row"
                style={{ flex: 1, minWidth: "240px" }}
                onSubmit={(e) => {
                  e.preventDefault();
                  setAppliedRegSearch(regSearchInput.trim());
                }}
              >
                <div className="admin-search-input-wrap">
                  <Search size={14} className="admin-search-icon" />
                  <input
                    type="text"
                    className="admin-input"
                    placeholder="Search student name or course..."
                    value={regSearchInput}
                    onChange={(e) => setRegSearchInput(e.target.value)}
                  />
                </div>
                <button type="submit" className="admin-refresh-btn">
                  Filter
                </button>
              </form>

              <select
                className="admin-select"
                value={regStatusFilter}
                onChange={(e) => setRegStatusFilter(e.target.value)}
              >
                <option value="All">Reg Status: All</option>
                {["Pending", "Registered", "Approved", "Rejected", "Cancelled"].map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>

              <select
                className="admin-select"
                value={attStatusFilter}
                onChange={(e) => setAttStatusFilter(e.target.value)}
              >
                <option value="All">Attendance: All</option>
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
                <option value="unmarked">Unmarked</option>
              </select>
            </div>
          )}

          {regError && (
            <div className="admin-alert is-error" role="alert">
              <div className="admin-alert-body">
                <AlertCircle size={15} />
                <span>{regError}</span>
              </div>
            </div>
          )}

          {!selectedEventId ? (
            <div className="admin-inline-empty">
              Select a training event above to inspect registrations and mark
              attendance.
            </div>
          ) : regLoading ? (
            <div className="admin-skeleton-stack">
              <div className="admin-row-skeleton" />
              <div className="admin-row-skeleton" />
            </div>
          ) : registrations.length === 0 ? (
            <div className="admin-inline-empty">
              No student registrations match the selected filters.
            </div>
          ) : (
            <div className="table-scroll-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Course &amp; Cohort</th>
                    <th>Registration</th>
                    <th>Attendance</th>
                    <th className="admin-col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {registrations.map((reg) => {
                    const isConfirmed = ["Registered", "Approved"].includes(
                      reg.registration_status
                    );
                    const isBusy = busyRegId === reg.id;
                    return (
                      <tr key={reg.id}>
                        <td>
                          <div className="admin-student-cell">
                            <strong>{reg.student_name}</strong>
                            <span>Registered {formatDate(reg.registered_at)}</span>
                          </div>
                        </td>
                        <td>
                          <div className="admin-student-cell">
                            <strong>{reg.course || "Unspecified"}</strong>
                            <span>
                              {[
                                reg.specialization,
                                reg.graduation_year
                                  ? `Class of ${reg.graduation_year}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </span>
                          </div>
                        </td>
                        <td>
                          <span className="admin-pill">
                            {reg.registration_status}
                          </span>
                        </td>
                        <td>
                          <div className="admin-student-cell">
                            <strong>
                              {reg.attendance_status || "Not marked"}
                            </strong>
                            {reg.attendance_marked_at && (
                              <span>
                                {formatDateTime(reg.attendance_marked_at)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="admin-col-actions">
                          <div className="admin-inline-actions">
                            <button
                              type="button"
                              className="admin-view-btn"
                              onClick={() => setDrawerProfileId(reg.profile_id)}
                            >
                              <Eye size={13} />
                              Profile
                            </button>

                            {reg.registration_status === "Pending" && (
                              <>
                                <button
                                  type="button"
                                  className="admin-refresh-btn admin-resume-dl-btn"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleRegistrationDecision(reg.id, "Approved")
                                  }
                                >
                                  <CheckCircle2 size={13} />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="admin-ghost-btn is-danger"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleRegistrationDecision(reg.id, "Rejected")
                                  }
                                >
                                  <XCircle size={13} />
                                  Reject
                                </button>
                              </>
                            )}

                            {isConfirmed && (
                              <>
                                <button
                                  type="button"
                                  className={`admin-refresh-btn admin-resume-dl-btn ${
                                    reg.attendance_status === "Present"
                                      ? "is-selected-present"
                                      : ""
                                  }`}
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleMarkAttendance(reg.id, "Present")
                                  }
                                >
                                  Present
                                </button>
                                <button
                                  type="button"
                                  className={`admin-refresh-btn admin-resume-dl-btn ${
                                    reg.attendance_status === "Absent"
                                      ? "is-selected-absent"
                                      : ""
                                  }`}
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleMarkAttendance(reg.id, "Absent")
                                  }
                                >
                                  Absent
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: REPORTS */}
      {activeTab === "reports" && (
        <section className="admin-panel" aria-label="Training attendance reports">
          <div className="admin-panel-head">
            <div>
              <h2>Event-Wise Registration &amp; Attendance Report</h2>
              <p>
                Summary of registrations, confirmed seats, attendance counts, and
                attendance percentages across all events.
              </p>
            </div>
            <button
              type="button"
              className="admin-primary-btn admin-btn-inline"
              onClick={() => handleExportCsv(null)}
              disabled={exportingCsv || reports.length === 0}
            >
              <Download size={14} />
              {exportingCsv ? "Exporting..." : "Download Full CSV"}
            </button>
          </div>

          {reports.length === 0 ? (
            <div className="admin-inline-empty">
              No training events recorded yet.
            </div>
          ) : (
            <div className="table-scroll-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Date &amp; Status</th>
                    <th>Registrations</th>
                    <th>Present / Absent</th>
                    <th>Attendance %</th>
                    <th className="admin-col-actions">Export</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((rep) => (
                    <tr key={rep.event_id}>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{rep.title}</strong>
                          <span>{rep.category}</span>
                        </div>
                      </td>
                      <td>
                        <div className="admin-student-cell">
                          <strong>{formatDate(rep.event_date)}</strong>
                          <span>{rep.status}</span>
                        </div>
                      </td>
                      <td>
                        <strong>{rep.total_registrations}</strong> /{" "}
                        {rep.max_capacity} ({rep.confirmed_count} confirmed)
                      </td>
                      <td>
                        {rep.present_count} present · {rep.absent_count} absent
                        {rep.unmarked_count > 0
                          ? ` (${rep.unmarked_count} unmarked)`
                          : ""}
                      </td>
                      <td>
                        <strong>{rep.attendance_pct}%</strong>
                      </td>
                      <td className="admin-col-actions">
                        <button
                          type="button"
                          className="admin-view-btn"
                          onClick={() => handleExportCsv(rep.event_id)}
                        >
                          <Download size={13} />
                          CSV
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Event Create/Edit Modal */}
      {eventModalOpen && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={editingEventId ? "Edit training event" : "Create training event"}
          onClick={(e) => {
            if (e.target === e.currentTarget) setEventModalOpen(false);
          }}
        >
          <div className="admin-modal admin-modal-lg">
            <div className="admin-drawer-header">
              <div>
                <span className="editorial-eyebrow">TRAINING &amp; EVENT</span>
                <h2>
                  {editingEventId
                    ? "Edit Training Event"
                    : "Create Training Event"}
                </h2>
              </div>
              <button
                type="button"
                className="admin-collapse-btn"
                onClick={() => setEventModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <form className="admin-modal-form" onSubmit={handleSaveEvent}>
              {eventFormError && (
                <div className="admin-alert is-error" role="alert">
                  <div className="admin-alert-body">
                    <AlertCircle size={15} />
                    <span>{eventFormError}</span>
                  </div>
                </div>
              )}

              <div className="admin-form-grid-2">
                <label className="admin-form-field">
                  <span>Event Title *</span>
                  <input
                    type="text"
                    required
                    className="admin-input admin-input-plain"
                    value={eventForm.title}
                    onChange={(e) =>
                      setEventForm((f) => ({ ...f, title: e.target.value }))
                    }
                    maxLength={200}
                  />
                </label>

                <label className="admin-form-field">
                  <span>Category *</span>
                  <select
                    className="admin-select"
                    value={eventForm.category}
                    onChange={(e) =>
                      setEventForm((f) => ({ ...f, category: e.target.value }))
                    }
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="admin-form-grid-2">
                <label className="admin-form-field">
                  <span>Instructor / Speaker</span>
                  <input
                    type="text"
                    className="admin-input admin-input-plain"
                    value={eventForm.speaker}
                    onChange={(e) =>
                      setEventForm((f) => ({ ...f, speaker: e.target.value }))
                    }
                    maxLength={160}
                  />
                </label>

                <label className="admin-form-field">
                  <span>Event Status *</span>
                  <select
                    className="admin-select"
                    value={eventForm.status}
                    onChange={(e) =>
                      setEventForm((f) => ({ ...f, status: e.target.value }))
                    }
                  >
                    {["Draft", "Published", "Completed", "Cancelled"].map(
                      (st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      )
                    )}
                  </select>
                </label>
              </div>

              <div className="admin-form-grid-3">
                <label className="admin-form-field">
                  <span>Event Date *</span>
                  <input
                    type="date"
                    required
                    className="admin-input admin-input-plain"
                    value={eventForm.event_date}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        event_date: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="admin-form-field">
                  <span>Start Time *</span>
                  <input
                    type="time"
                    required
                    className="admin-input admin-input-plain"
                    value={eventForm.start_time}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        start_time: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="admin-form-field">
                  <span>End Time *</span>
                  <input
                    type="time"
                    required
                    className="admin-input admin-input-plain"
                    value={eventForm.end_time}
                    onChange={(e) =>
                      setEventForm((f) => ({ ...f, end_time: e.target.value }))
                    }
                  />
                </label>
              </div>

              <div className="admin-form-grid-3">
                <label className="admin-form-field">
                  <span>Venue or Meeting Link</span>
                  <input
                    type="text"
                    placeholder="Auditorium B or https://meet..."
                    className="admin-input admin-input-plain"
                    value={eventForm.venue_or_link}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        venue_or_link: e.target.value,
                      }))
                    }
                    maxLength={400}
                  />
                </label>
                <label className="admin-form-field">
                  <span>Max Capacity *</span>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    className="admin-input admin-input-plain"
                    value={eventForm.max_capacity}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        max_capacity: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="admin-form-field">
                  <span>Registration Deadline</span>
                  <input
                    type="date"
                    className="admin-input admin-input-plain"
                    value={eventForm.registration_deadline}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        registration_deadline: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <label className="admin-form-field">
                <span>Description</span>
                <textarea
                  rows={3}
                  className="admin-textarea"
                  value={eventForm.description}
                  onChange={(e) =>
                    setEventForm((f) => ({
                      ...f,
                      description: e.target.value,
                    }))
                  }
                  maxLength={4000}
                />
              </label>

              <div className="admin-form-grid-2">
                <label className="admin-checkbox-field">
                  <input
                    type="checkbox"
                    checked={eventForm.is_online}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        is_online: e.target.checked,
                      }))
                    }
                  />
                  <span>Online event (virtual meeting link)</span>
                </label>

                <label className="admin-checkbox-field">
                  <input
                    type="checkbox"
                    checked={eventForm.requires_approval}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        requires_approval: e.target.checked,
                      }))
                    }
                  />
                  <span>Require admin approval for registrations</span>
                </label>
              </div>

              <label className="admin-checkbox-field">
                <input
                  type="checkbox"
                  checked={eventForm.target_all_students}
                  onChange={(e) =>
                    setEventForm((f) => ({
                      ...f,
                      target_all_students: e.target.checked,
                    }))
                  }
                />
                <span>Open to all students</span>
              </label>

              {!eventForm.target_all_students && (
                <label className="admin-form-field">
                  <span>Target Courses / Departments (comma-separated)</span>
                  <input
                    type="text"
                    placeholder="e.g. B.Tech, BCA, MCA"
                    className="admin-input admin-input-plain"
                    value={eventForm.target_courses_text}
                    onChange={(e) =>
                      setEventForm((f) => ({
                        ...f,
                        target_courses_text: e.target.value,
                      }))
                    }
                  />
                </label>
              )}

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="admin-refresh-btn"
                  onClick={() => setEventModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-primary-btn"
                  disabled={eventSaving}
                >
                  {eventSaving ? "Saving..." : "Save Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Profile Quick Drawer */}
      {drawerProfileId && (
        <div
          className="admin-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Participant profile details"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerProfileId("");
          }}
        >
          <aside className="admin-drawer">
            <div className="admin-drawer-header">
              <div>
                <span className="editorial-eyebrow">PARTICIPANT PROFILE</span>
                <h2>{drawerDetail?.summary?.full_name || "Loading student..."}</h2>
              </div>
              <button
                type="button"
                className="admin-collapse-btn"
                onClick={() => setDrawerProfileId("")}
                aria-label="Close participant profile"
              >
                <X size={16} />
              </button>
            </div>
            <div className="admin-drawer-body">
              {drawerLoading ? (
                <div className="admin-skeleton-stack">
                  <div className="admin-panel-skeleton" />
                </div>
              ) : drawerError ? (
                <div className="admin-alert is-error" role="alert">
                  <div className="admin-alert-body">
                    <AlertCircle size={15} />
                    <span>{drawerError}</span>
                  </div>
                </div>
              ) : drawerDetail ? (
                <section className="admin-detail-section">
                  <h3>
                    <GraduationCap size={15} /> Academic Summary
                  </h3>
                  <dl className="admin-detail-meta">
                    <div>
                      <dt>Course</dt>
                      <dd>{drawerDetail.summary.course || "Not specified"}</dd>
                    </div>
                    <div>
                      <dt>Specialization</dt>
                      <dd>
                        {drawerDetail.summary.specialization || "Not specified"}
                      </dd>
                    </div>
                    <div>
                      <dt>Graduation Year</dt>
                      <dd>
                        {drawerDetail.summary.graduation_year || "Not specified"}
                      </dd>
                    </div>
                    <div>
                      <dt>Target Role</dt>
                      <dd>
                        {drawerDetail.summary.target_role || "Not specified"}
                      </dd>
                    </div>
                  </dl>
                </section>
              ) : null}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
