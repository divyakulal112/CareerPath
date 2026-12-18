import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ExternalLink,
  History,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  applyToPlacementDrive,
  getMyPlacementApplications,
  getStudentPlacementDriveDetail,
  getStudentPlacementDrives,
} from "../services/api";
import "../styles/placementOpportunities.css";

function formatDate(iso) {
  if (!iso) return "No deadline specified";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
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

export default function PlacementOpportunities() {
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedDriveId = searchParams.get("drive") || "";
  const activeTab =
    !focusedDriveId && searchParams.get("tab") === "applications"
      ? "applications"
      : "drives";

  const setActiveTab = (tab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "applications") {
      next.delete("drive");
      next.set("tab", "applications");
    } else {
      next.delete("tab");
    }
    setSearchParams(next, { replace: true });
  };

  const [drives, setDrives] = useState([]);
  const [focusedDrive, setFocusedDrive] = useState(null);
  const [focusedDriveError, setFocusedDriveError] = useState("");
  const [myApps, setMyApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // "all" | "eligible" | "applied"
  const [applyingDriveId, setApplyingDriveId] = useState("");
  const [expandedHistoryId, setExpandedHistoryId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let isActive = true;

    async function loadPlacementData() {
      setLoading(true);
      setError("");
      setFocusedDriveError("");
      try {
        const [drivesData, appsData] = await Promise.all([
          getStudentPlacementDrives({ signal: controller.signal }),
          getMyPlacementApplications({ signal: controller.signal }),
        ]);
        if (!isActive) return;
        setDrives(drivesData);
        setMyApps(appsData);

        if (focusedDriveId) {
          const matchedOpen = drivesData.find((d) => d.id === focusedDriveId);
          if (matchedOpen) {
            setFocusedDrive(matchedOpen);
          } else {
            try {
              const detail = await getStudentPlacementDriveDetail(
                focusedDriveId,
                { signal: controller.signal }
              );
              if (isActive) {
                setFocusedDrive(detail || null);
              }
            } catch (detailErr) {
              if (isActive && detailErr?.name !== "AbortError") {
                setFocusedDrive(null);
                setFocusedDriveError(
                  detailErr?.message ||
                    "The linked placement drive could not be found."
                );
              }
            }
          }
        } else {
          setFocusedDrive(null);
        }
      } catch (err) {
        if (!isActive || err?.name === "AbortError") return;
        setError(err?.message || "Failed to load placement opportunities.");
      } finally {
        if (isActive) {
          setLoading(false);
        }
      }
    }

    loadPlacementData();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [focusedDriveId, reloadNonce]);

  const filteredDrives = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return drives.filter((drive) => {
      if (filterMode === "eligible" && !drive.eligibility?.is_eligible) {
        return false;
      }
      if (filterMode === "applied" && !drive.already_applied) {
        return false;
      }
      if (!needle) return true;
      const haystack = [
        drive.job_title,
        drive.company?.name,
        drive.company?.industry,
        drive.location,
        ...(drive.required_skills || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [drives, search, filterMode]);

  const eligibleCount = useMemo(
    () => drives.filter((d) => d.eligibility?.is_eligible).length,
    [drives]
  );

  const handleApply = async (drive) => {
    setApplyingDriveId(drive.id);
    setError("");
    setSuccessMsg("");
    try {
      await applyToPlacementDrive(drive.id);
      setSuccessMsg(
        `Application submitted for ${drive.job_title} at ${drive.company?.name}.`
      );
      setReloadNonce((n) => n + 1);
    } catch (err) {
      setError(err?.message || "Unable to submit application.");
    } finally {
      setApplyingDriveId("");
    }
  };

  return (
    <div className="po-page">
      {/* Header */}
      <header className="po-header">
        <div>
          <span className="editorial-eyebrow">CAMPUS PLACEMENTS</span>
          <h1>Placement Opportunities</h1>
          <p className="po-subtitle">
            Explore official campus placement drives published by your college
            placement cell, check your live eligibility, and track your
            applications.
          </p>
        </div>

        <button
          type="button"
          className="po-refresh-btn"
          onClick={() => setReloadNonce((n) => n + 1)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? "po-spin" : ""} />
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      {/* Compact Summary Strip */}
      <section className="po-summary-grid" aria-label="Placement overview">
        <article className="po-summary-card">
          <span>Open Campus Drives</span>
          <strong>{loading ? "—" : drives.length}</strong>
        </article>
        <article className="po-summary-card">
          <span>Eligible For You</span>
          <strong>{loading ? "—" : eligibleCount}</strong>
        </article>
        <article className="po-summary-card">
          <span>My Campus Applications</span>
          <strong>{loading ? "—" : myApps.length}</strong>
        </article>
      </section>

      {error && (
        <div className="po-alert is-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="po-alert is-success" role="status">
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {focusedDriveError && (
        <div className="po-alert is-error" role="alert">
          <AlertCircle size={16} />
          <span>{focusedDriveError}</span>
        </div>
      )}

      {/* Highlighted Deep-Linked Drive from Notification */}
      {focusedDrive && activeTab === "drives" && (
        <section
          className="po-focused-wrap"
          aria-label="Selected placement drive from notification"
        >
          <div className="po-focused-bar">
            <span>Selected Placement Opportunity</span>
            <button
              type="button"
              className="po-clear-focus-btn"
              onClick={() => {
                const next = new URLSearchParams(searchParams);
                next.delete("drive");
                setSearchParams(next, { replace: true });
              }}
            >
              <X size={13} />
              Clear highlight
            </button>
          </div>
          {(() => {
            const drive = focusedDrive;
            const isEligible = Boolean(drive.eligibility?.is_eligible);
            const isOpen = drive.status === "Open";
            const matchedSet = new Set(
              (drive.eligibility?.matched_skills || []).map((s) =>
                s.toLowerCase()
              )
            );
            const canApply =
              isOpen &&
              isEligible &&
              !drive.already_applied &&
              !drive.is_deadline_passed;

            return (
              <article className="po-drive-card is-focused">
                <div className="po-drive-top">
                  <div>
                    <div className="po-title-row">
                      <h2>{drive.job_title}</h2>
                      <span
                        className={`po-elig-badge ${
                          isOpen
                            ? isEligible
                              ? "is-eligible"
                              : "is-ineligible"
                            : "is-closed"
                        }`}
                      >
                        {!isOpen
                          ? `Drive ${drive.status}`
                          : isEligible
                            ? "Eligible"
                            : "Not Eligible"}
                      </span>
                    </div>
                    <div className="po-company-row">
                      <Building2 size={14} />
                      <strong>{drive.company?.name}</strong>
                      {drive.company?.industry && (
                        <span>· {drive.company.industry}</span>
                      )}
                      {drive.company?.website && (
                        <a
                          href={drive.company.website}
                          target="_blank"
                          rel="noreferrer"
                          className="po-ext-link"
                        >
                          Website <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="po-apply-area">
                    {drive.already_applied ? (
                      <span className="po-applied-badge">
                        Status: {drive.application_status || "Applied"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="po-apply-btn"
                        disabled={!canApply || applyingDriveId === drive.id}
                        onClick={() => handleApply(drive)}
                      >
                        <Send size={13} />
                        {applyingDriveId === drive.id
                          ? "Submitting..."
                          : !isOpen
                            ? `Drive ${drive.status}`
                            : drive.is_deadline_passed
                              ? "Deadline Passed"
                              : isEligible
                                ? "Apply Now"
                                : "Ineligible"}
                      </button>
                    )}
                  </div>
                </div>
                {drive.job_description && (
                  <p className="po-job-desc">{drive.job_description}</p>
                )}
                <div className="po-meta-strip">
                  {drive.location && (
                    <span>
                      <MapPin size={13} /> {drive.location}
                    </span>
                  )}
                  {drive.salary_package && (
                    <span>
                      <Wallet size={13} /> {drive.salary_package}
                    </span>
                  )}
                  <span>
                    <Calendar size={13} /> Deadline:{" "}
                    {formatDate(drive.application_deadline)}
                  </span>
                </div>
                {drive.required_skills?.length > 0 && (
                  <div className="po-skill-chips">
                    {drive.required_skills.map((skill) => (
                      <span
                        key={skill}
                        className={`po-skill-chip ${
                          matchedSet.has(skill.toLowerCase())
                            ? "is-matched"
                            : "is-missing"
                        }`}
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}
                {!isOpen && (
                  <p className="po-closed-note">
                    This placement drive is currently{" "}
                    <strong>{drive.status}</strong> and is no longer accepting
                    new applications.
                  </p>
                )}
              </article>
            );
          })()}
        </section>
      )}

      {/* Tabs */}
      <div className="po-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "drives"}
          className={`po-tab-btn ${activeTab === "drives" ? "is-active" : ""}`}
          onClick={() => setActiveTab("drives")}
        >
          <Briefcase size={14} />
          Open Drives ({drives.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "applications"}
          className={`po-tab-btn ${activeTab === "applications" ? "is-active" : ""}`}
          onClick={() => setActiveTab("applications")}
        >
          <Building2 size={14} />
          My Campus Applications ({myApps.length})
        </button>
      </div>

      {/* TAB 1: OPEN PLACEMENT DRIVES */}
      {activeTab === "drives" && (
        <section className="po-section" aria-label="Open placement drives">
          <div className="po-toolbar">
            <div className="po-search-wrap">
              <Search size={15} className="po-search-icon" aria-hidden="true" />
              <input
                type="text"
                className="po-search-input"
                placeholder="Search by job title, company, location, or skill..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="po-filter-pills">
              {[
                ["all", "All Drives"],
                ["eligible", "Eligible Only"],
                ["applied", "Applied"],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`po-pill-btn ${filterMode === val ? "is-active" : ""}`}
                  onClick={() => setFilterMode(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="po-skeleton-list" aria-busy="true">
              <div className="po-skeleton-card" />
              <div className="po-skeleton-card" />
            </div>
          ) : filteredDrives.length === 0 ? (
            <div className="po-empty-box">
              {drives.length === 0
                ? "No open campus placement drives are available right now. Check back soon!"
                : "No placement drives match your current search or filter."}
            </div>
          ) : (
            <div className="po-drive-grid">
              {filteredDrives.map((drive) => {
                const isEligible = Boolean(drive.eligibility?.is_eligible);
                const matchedSet = new Set(
                  (drive.eligibility?.matched_skills || []).map((s) =>
                    s.toLowerCase()
                  )
                );
                const canApply =
                  isEligible &&
                  !drive.already_applied &&
                  !drive.is_deadline_passed &&
                  drive.status === "Open";

                return (
                  <article key={drive.id} className="po-drive-card">
                    <div className="po-drive-top">
                      <div>
                        <div className="po-title-row">
                          <h2>{drive.job_title}</h2>
                          <span
                            className={`po-elig-badge ${
                              isEligible ? "is-eligible" : "is-ineligible"
                            }`}
                          >
                            {isEligible ? (
                              <>
                                <CheckCircle2 size={12} /> Eligible
                              </>
                            ) : (
                              <>
                                <XCircle size={12} /> Not Eligible
                              </>
                            )}
                          </span>
                        </div>

                        <div className="po-company-row">
                          <Building2 size={14} />
                          <strong>{drive.company?.name}</strong>
                          {drive.company?.industry && (
                            <span>· {drive.company.industry}</span>
                          )}
                          {drive.company?.website && (
                            <a
                              href={drive.company.website}
                              target="_blank"
                              rel="noreferrer"
                              className="po-ext-link"
                            >
                              Website <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="po-apply-area">
                        {drive.already_applied ? (
                          <span className="po-applied-badge">
                            Status: {drive.application_status || "Applied"}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="po-apply-btn"
                            disabled={!canApply || applyingDriveId === drive.id}
                            onClick={() => handleApply(drive)}
                          >
                            <Send size={13} />
                            {applyingDriveId === drive.id
                              ? "Submitting..."
                              : drive.is_deadline_passed
                                ? "Deadline Passed"
                                : isEligible
                                  ? "Apply Now"
                                  : "Ineligible"}
                          </button>
                        )}
                      </div>
                    </div>

                    {drive.company?.description && (
                      <p className="po-company-desc">
                        {drive.company.description}
                      </p>
                    )}

                    {drive.job_description && (
                      <p className="po-job-desc">{drive.job_description}</p>
                    )}

                    <div className="po-meta-strip">
                      {drive.location && (
                        <span>
                          <MapPin size={13} /> {drive.location}
                        </span>
                      )}
                      {drive.salary_package && (
                        <span>
                          <Wallet size={13} /> {drive.salary_package}
                        </span>
                      )}
                      <span>
                        <Calendar size={13} /> Deadline:{" "}
                        {formatDate(drive.application_deadline)}
                      </span>
                    </div>

                    <div className="po-criteria-box">
                      <span className="po-criteria-label">
                        Eligibility Criteria
                      </span>
                      <div className="po-criteria-tags">
                        <span>
                          Courses:{" "}
                          {drive.eligible_courses?.length > 0
                            ? drive.eligible_courses.join(", ")
                            : "All courses"}
                        </span>
                        <span>
                          Graduation Years:{" "}
                          {drive.eligible_graduation_years?.length > 0
                            ? drive.eligible_graduation_years.join(", ")
                            : "All years"}
                        </span>
                        <span>
                          Min Profile: {drive.min_profile_completion_pct}%
                        </span>
                        <span>
                          Resume:{" "}
                          {drive.require_resume ? "Required" : "Optional"}
                        </span>
                      </div>

                      {drive.required_skills?.length > 0 && (
                        <div className="po-skill-chips">
                          {drive.required_skills.map((skill) => {
                            const matched = matchedSet.has(skill.toLowerCase());
                            return (
                              <span
                                key={skill}
                                className={`po-skill-chip ${
                                  matched ? "is-matched" : "is-missing"
                                }`}
                              >
                                {skill}
                              </span>
                            );
                          })}
                        </div>
                      )}

                      {!isEligible &&
                        drive.eligibility?.unmet_criteria?.length > 0 && (
                          <ul className="po-unmet-list">
                            {drive.eligibility.unmet_criteria.map((reason) => (
                              <li key={reason}>{reason}</li>
                            ))}
                          </ul>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MY CAMPUS APPLICATIONS */}
      {activeTab === "applications" && (
        <section className="po-section" aria-label="My campus applications">
          {loading ? (
            <div className="po-skeleton-list">
              <div className="po-skeleton-card" />
            </div>
          ) : myApps.length === 0 ? (
            <div className="po-empty-box">
              You haven&apos;t applied to any campus placement drives yet.
              Explore the <strong>Open Drives</strong> tab to apply to eligible
              opportunities.
            </div>
          ) : (
            <div className="po-drive-grid">
              {myApps.map((app) => (
                <article key={app.id} className="po-drive-card">
                  <div className="po-drive-top">
                    <div>
                      <div className="po-title-row">
                        <h2>{app.job_title}</h2>
                        <span className="po-applied-badge">{app.status}</span>
                      </div>
                      <div className="po-company-row">
                        <Building2 size={14} />
                        <strong>{app.company_name}</strong>
                        {app.company_industry && (
                          <span>· {app.company_industry}</span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="po-refresh-btn"
                      onClick={() =>
                        setExpandedHistoryId((prev) =>
                          prev === app.id ? "" : app.id
                        )
                      }
                    >
                      <History size={13} />
                      Status History ({app.status_history?.length || 0})
                    </button>
                  </div>

                  <div className="po-meta-strip">
                    {app.location && (
                      <span>
                        <MapPin size={13} /> {app.location}
                      </span>
                    )}
                    {app.salary_package && (
                      <span>
                        <Wallet size={13} /> {app.salary_package}
                      </span>
                    )}
                    <span>
                      <Calendar size={13} /> Applied:{" "}
                      {formatDate(app.applied_at)}
                    </span>
                  </div>

                  {expandedHistoryId === app.id && (
                    <div className="po-history-box">
                      <h3>Application Timeline</h3>
                      {app.status_history?.length === 0 ? (
                        <p>No status updates recorded yet.</p>
                      ) : (
                        <ul>
                          {app.status_history.map((h) => (
                            <li key={h.id}>
                              <strong>
                                {h.from_status
                                  ? `${h.from_status} → ${h.to_status}`
                                  : h.to_status}
                              </strong>
                              <span>{formatDateTime(h.changed_at)}</span>
                              {h.note && <p>{h.note}</p>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
