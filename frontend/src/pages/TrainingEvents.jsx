import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Video,
  X,
  XCircle,
} from "lucide-react";
import {
  cancelStudentTrainingEvent,
  getMyTrainingRegistrations,
  getStudentTrainingEventDetail,
  getStudentTrainingEvents,
  registerStudentTrainingEvent,
} from "../services/api";
import "../styles/trainingEvents.css";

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

export default function TrainingEvents() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedEventId = searchParams.get("event") || "";
  const activeTab =
    !focusedEventId && searchParams.get("tab") === "registrations"
      ? "registrations"
      : "events";

  const setActiveTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "registrations") {
      next.delete("event");
      next.set("tab", "registrations");
    } else {
      next.delete("tab");
    }
    setSearchParams(next, { replace: true });
  };

  const [events, setEvents] = useState([]);
  const [focusedEvent, setFocusedEvent] = useState(null);
  const [focusedError, setFocusedError] = useState("");
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [busyEventId, setBusyEventId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadAll() {
      setLoading(true);
      setError("");
      setFocusedError("");
      try {
        const [evData, regData] = await Promise.all([
          getStudentTrainingEvents({ signal: controller.signal }),
          getMyTrainingRegistrations({ signal: controller.signal }),
        ]);
        if (!isActive) return;
        setEvents(evData);
        setRegistrations(regData);

        if (focusedEventId) {
          const inList = evData.find((e) => e.id === focusedEventId);
          if (inList) {
            setFocusedEvent(inList);
          } else {
            try {
              const detail = await getStudentTrainingEventDetail(focusedEventId, {
                signal: controller.signal,
              });
              if (isActive) setFocusedEvent(detail || null);
            } catch (dErr) {
              if (isActive && dErr?.name !== "AbortError") {
                setFocusedEvent(null);
                setFocusedError(
                  dErr?.message || "The linked training event could not be found."
                );
              }
            }
          }
        } else {
          setFocusedEvent(null);
        }
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(err?.message || "Failed to load training events.");
      } finally {
        if (isActive) setLoading(false);
      }
    }

    loadAll();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [focusedEventId, reloadNonce]);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(events.map((e) => e.category)))],
    [events]
  );

  const filteredEvents = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== "All" && ev.category !== categoryFilter) {
        return false;
      }
      if (!needle) return true;
      const hay = [ev.title, ev.category, ev.speaker, ev.venue_or_link]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [events, search, categoryFilter]);

  const handleRegister = async (ev) => {
    setBusyEventId(ev.id);
    setError("");
    setSuccessMsg("");
    try {
      const reg = await registerStudentTrainingEvent(ev.id);
      setSuccessMsg(
        reg.registration_status === "Pending"
          ? `Registration submitted for "${ev.title}" (awaiting admin approval).`
          : `Successfully registered for "${ev.title}".`
      );
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err?.message || "Unable to register for event.");
    } finally {
      setBusyEventId("");
    }
  };

  const handleCancel = async (eventId, title) => {
    setBusyEventId(eventId);
    setError("");
    setSuccessMsg("");
    try {
      await cancelStudentTrainingEvent(eventId);
      setSuccessMsg(`Cancelled your registration for "${title}".`);
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err?.message || "Unable to cancel registration.");
    } finally {
      setBusyEventId("");
    }
  };

  const activeRegsCount = registrations.filter((r) =>
    ["Pending", "Registered", "Approved"].includes(r.registration_status)
  ).length;
  const attendedCount = registrations.filter(
    (r) => r.attendance_status === "Present"
  ).length;

  const renderEventCard = (ev, isFocused = false) => {
    const isEligible = Boolean(ev.eligibility?.is_eligible);
    const regStatus = ev.my_registration_status;
    const isActiveReg = ["Pending", "Registered", "Approved"].includes(
      regStatus
    );
    const canCancel =
      isActiveReg &&
      !["Completed", "Cancelled"].includes(ev.status) &&
      !ev.my_attendance_status;
    const canRegister =
      ev.status === "Published" &&
      isEligible &&
      (!regStatus || regStatus === "Cancelled") &&
      !ev.is_deadline_passed &&
      ev.seats_remaining > 0;

    return (
      <article
        key={`${isFocused ? "focused-" : ""}${ev.id}`}
        className={`te-card ${isFocused ? "is-focused" : ""}`}
      >
        <div className="te-card-top">
          <div>
            <div className="te-title-row">
              <h2>{ev.title}</h2>
              <span className="te-category-pill">{ev.category}</span>
              <span
                className={`te-elig-badge ${
                  ev.status !== "Published"
                    ? "is-closed"
                    : isEligible
                      ? "is-eligible"
                      : "is-ineligible"
                }`}
              >
                {ev.status !== "Published" ? (
                  ev.status
                ) : isEligible ? (
                  <>
                    <CheckCircle2 size={12} /> Eligible
                  </>
                ) : (
                  <>
                    <XCircle size={12} /> Restricted
                  </>
                )}
              </span>
            </div>
            {ev.speaker && (
              <p className="te-speaker">Instructor / Speaker: {ev.speaker}</p>
            )}
          </div>

          <div className="te-action-area">
            {isActiveReg ? (
              <div className="te-reg-actions">
                <span className="te-status-pill">Status: {regStatus}</span>
                {canCancel && (
                  <button
                    type="button"
                    className="te-cancel-btn"
                    disabled={busyEventId === ev.id}
                    onClick={() => handleCancel(ev.id, ev.title)}
                  >
                    {busyEventId === ev.id ? "Cancelling..." : "Cancel"}
                  </button>
                )}
              </div>
            ) : regStatus === "Rejected" ? (
              <span className="te-status-pill is-rejected">Rejected</span>
            ) : (
              <button
                type="button"
                className="te-register-btn"
                disabled={!canRegister || busyEventId === ev.id}
                onClick={() => handleRegister(ev)}
              >
                {busyEventId === ev.id
                  ? "Submitting..."
                  : ev.status !== "Published"
                    ? ev.status
                    : ev.is_deadline_passed
                      ? "Deadline Passed"
                      : ev.seats_remaining <= 0
                        ? "Full Capacity"
                        : isEligible
                          ? ev.requires_approval
                            ? "Request Seat"
                            : "Register"
                          : "Not Eligible"}
              </button>
            )}
          </div>
        </div>

        {ev.description && <p className="te-desc">{ev.description}</p>}

        <div className="te-meta-strip">
          <span>
            <CalendarDays size={13} /> {formatDate(ev.event_date)} ·{" "}
            {ev.start_time}–{ev.end_time}
          </span>
          <span>
            {ev.is_online ? <Video size={13} /> : <MapPin size={13} />}
            {ev.venue_or_link || (ev.is_online ? "Online session" : "Campus venue")}
          </span>
          <span>
            <Users size={13} /> {ev.seats_remaining} of {ev.max_capacity} seats
            left
          </span>
          <span>
            <Clock size={13} /> Deadline:{" "}
            {ev.registration_deadline
              ? formatDate(ev.registration_deadline)
              : "Until event"}
          </span>
        </div>

        <div className="te-audience-note">
          Audience:{" "}
          {ev.target_all_students || ev.target_courses?.length === 0
            ? "All students"
            : ev.target_courses.join(", ")}
          {ev.requires_approval ? " · Admin approval required" : ""}
        </div>

        {!isEligible && ev.eligibility?.reason && (
          <p className="te-ineligible-note">{ev.eligibility.reason}</p>
        )}
      </article>
    );
  };

  return (
    <div className="te-page">
      <header className="te-header">
        <div>
          <span className="editorial-eyebrow">CAREER DEVELOPMENT</span>
          <h1>Training &amp; Events</h1>
          <p className="te-subtitle">
            Browse campus workshops, technical trainings, webinars, and
            placement prep sessions, manage your registrations, and view
            attendance records.
          </p>
        </div>

        <button
          type="button"
          className="te-refresh-btn"
          onClick={() => setReloadNonce((n) => n + 1)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? "te-spin" : ""} />
          Refresh
        </button>
      </header>

      <section className="te-summary-grid" aria-label="Training summary">
        <article className="te-summary-card">
          <span>Upcoming Events</span>
          <strong>{loading ? "—" : events.length}</strong>
        </article>
        <article className="te-summary-card">
          <span>My Active Registrations</span>
          <strong>{loading ? "—" : activeRegsCount}</strong>
        </article>
        <article className="te-summary-card">
          <span>Sessions Attended</span>
          <strong>{loading ? "—" : attendedCount}</strong>
        </article>
      </section>

      {error && (
        <div className="te-alert is-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {focusedError && (
        <div className="te-alert is-error" role="alert">
          <AlertCircle size={16} />
          <span>{focusedError}</span>
        </div>
      )}

      {successMsg && (
        <div className="te-alert is-success" role="status">
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {focusedEvent && activeTab === "events" && (
        <section className="te-focused-wrap" aria-label="Highlighted training event">
          <div className="te-focused-bar">
            <span>Selected Event</span>
            <button
              type="button"
              className="te-clear-focus-btn"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete("event");
                setSearchParams(next, { replace: true });
              }}
            >
              <X size={13} /> Clear highlight
            </button>
          </div>
          {renderEventCard(focusedEvent, true)}
        </section>
      )}

      <div className="te-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "events"}
          className={`te-tab-btn ${activeTab === "events" ? "is-active" : ""}`}
          onClick={() => setActiveTab("events")}
        >
          <CalendarDays size={14} />
          Available Events ({events.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "registrations"}
          className={`te-tab-btn ${
            activeTab === "registrations" ? "is-active" : ""
          }`}
          onClick={() => setActiveTab("registrations")}
        >
          <UserCheck size={14} />
          My Registrations ({registrations.length})
        </button>
      </div>

      {activeTab === "events" && (
        <section className="te-section" aria-label="Published training events">
          <div className="te-toolbar">
            <div className="te-search-wrap">
              <Search size={15} className="te-search-icon" />
              <input
                type="text"
                className="te-search-input"
                placeholder="Search workshops, speakers, categories, or venues..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="te-select"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat === "All" ? "All Categories" : cat}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="te-skeleton-list">
              <div className="te-skeleton-card" />
              <div className="te-skeleton-card" />
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="te-empty-box">
              {events.length === 0
                ? "No published training events are scheduled right now."
                : "No training events match your current search or category."}
            </div>
          ) : (
            <div className="te-card-list">
              {filteredEvents.map((ev) => renderEventCard(ev, false))}
            </div>
          )}
        </section>
      )}

      {activeTab === "registrations" && (
        <section className="te-section" aria-label="My training registrations">
          {loading ? (
            <div className="te-skeleton-list">
              <div className="te-skeleton-card" />
            </div>
          ) : registrations.length === 0 ? (
            <div className="te-empty-box">
              You haven&apos;t registered for any training events yet.
            </div>
          ) : (
            <div className="te-card-list">
              {registrations.map((reg) => {
                const canCancel =
                  ["Pending", "Registered", "Approved"].includes(
                    reg.registration_status
                  ) &&
                  !["Completed", "Cancelled"].includes(reg.event_status) &&
                  !reg.attendance_status;

                return (
                  <article key={reg.id} className="te-card">
                    <div className="te-card-top">
                      <div>
                        <div className="te-title-row">
                          <h2>{reg.title}</h2>
                          <span className="te-category-pill">{reg.category}</span>
                        </div>
                        {reg.speaker && (
                          <p className="te-speaker">Speaker: {reg.speaker}</p>
                        )}
                      </div>

                      <div className="te-reg-actions">
                        <span className="te-status-pill">
                          {reg.registration_status}
                        </span>
                        <span
                          className={`te-elig-badge ${
                            reg.attendance_status === "Present"
                              ? "is-eligible"
                              : reg.attendance_status === "Absent"
                                ? "is-closed"
                                : "is-neutral"
                          }`}
                        >
                          Attendance: {reg.attendance_status || "Pending"}
                        </span>
                        {canCancel && (
                          <button
                            type="button"
                            className="te-cancel-btn"
                            disabled={busyEventId === reg.event_id}
                            onClick={() => handleCancel(reg.event_id, reg.title)}
                          >
                            {busyEventId === reg.event_id
                              ? "Cancelling..."
                              : "Cancel"}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="te-meta-strip">
                      <span>
                        <CalendarDays size={13} /> {formatDate(reg.event_date)} ·{" "}
                        {reg.start_time}–{reg.end_time}
                      </span>
                      <span>
                        {reg.is_online ? <Video size={13} /> : <MapPin size={13} />}
                        {reg.venue_or_link || "Campus / Online"}
                      </span>
                      <span>Event Status: {reg.event_status}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
