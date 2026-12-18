import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Eye,
  Globe,
  GraduationCap,
  Info,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  createApplication,
  deleteApplication,
  getMyApplications,
  getOpportunities,
} from "../services/api";
import "../styles/careerExplorer.css";

const COUNTRY_OPTIONS = [
  "All Countries",
  "India",
  "United States",
  "United Kingdom",
  "Canada",
  "Germany",
  "Singapore",
  "Australia",
];

const WORK_MODE_OPTIONS = ["All Work Modes", "Remote", "Hybrid", "On-site"];

const OPPORTUNITY_TYPE_OPTIONS = [
  "All Types",
  "Full-Time",
  "Part-Time",
  "Internship",
  "Work From Home",
];

function resolveYouth4workTypeParam(activeTab, workMode, opportunityType) {
  if (activeTab === "internships" || opportunityType === "Internship") {
    return "internship";
  }
  if (workMode === "Remote" || opportunityType === "Work From Home") {
    return "work-from-home";
  }
  if (opportunityType === "Full-Time") {
    return "full-time";
  }
  if (opportunityType === "Part-Time") {
    return "part-time";
  }
  return undefined;
}

function mapApiOpportunity(item) {
  return {
    id: item.id,
    externalId: item.external_id || null,
    title: item.title || "Untitled Opportunity",
    company: item.company || null,
    location: item.location || null,
    workMode: item.work_mode || null,
    opportunityType: item.opportunity_type || null,
    category: item.category || "job",
    experienceYears: item.experience_years || null,
    skills: Array.isArray(item.skills) ? item.skills : [],
    postedDate: item.posted_date || null,
    source: item.source || null,
    sourceUrl: item.source_url || null,
    matchScore:
      typeof item.match_score === "number" ? item.match_score : null,
    matchedSkills: Array.isArray(item.matched_skills)
      ? item.matched_skills
      : [],
    missingSkills: Array.isArray(item.missing_skills)
      ? item.missing_skills
      : [],
    totalRequiredSkills:
      typeof item.total_required_skills === "number"
        ? item.total_required_skills
        : 0,
    matchedSkillCount:
      typeof item.matched_skill_count === "number"
        ? item.matched_skill_count
        : 0,
    matchStatus: item.match_status || "insufficient_listing_data",
    explanation: typeof item.explanation === "string" ? item.explanation : "",
  };
}

function SkillAlignmentPanel({ opportunity, compact = false }) {
  const {
    matchScore,
    matchStatus,
    matchedSkills,
    missingSkills,
    matchedSkillCount,
    totalRequiredSkills,
    explanation,
  } = opportunity;

  if (matchStatus === "calculated" && typeof matchScore === "number") {
    const safeScore = Math.min(100, Math.max(0, Math.round(matchScore)));
    const visibleMatched = compact ? matchedSkills.slice(0, 4) : matchedSkills;
    const visibleMissing = compact ? missingSkills.slice(0, 4) : missingSkills;

    return (
      <div className="ce-match-panel is-calculated" aria-label="Skill alignment">
        <div className="ce-match-header">
          <div className="ce-match-title">
            <Sparkles size={14} aria-hidden="true" />
            <span>Skill Alignment</span>
          </div>
          <div className="ce-match-score-wrap">
            <strong className="ce-match-percent">{safeScore}%</strong>
            <span className="ce-match-ratio">
              {matchedSkillCount}/{totalRequiredSkills} skills
            </span>
          </div>
        </div>

        <div
          className="ce-match-progress-track"
          role="progressbar"
          aria-label="Skill alignment percentage"
          aria-valuenow={safeScore}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="ce-match-progress-fill"
            style={{ width: `${safeScore}%` }}
          />
        </div>

        <div className="ce-match-skills-groups">
          {matchedSkills.length > 0 && (
            <div className="ce-match-skill-row">
              <span className="ce-match-group-label is-matched">Matched:</span>
              <div className="ce-skill-chips">
                {visibleMatched.map((skill) => (
                  <span key={`m-${skill}`} className="ce-badge ce-badge-matched">
                    {skill}
                  </span>
                ))}
                {compact && matchedSkills.length > visibleMatched.length && (
                  <span className="ce-badge ce-badge-neutral">
                    +{matchedSkills.length - visibleMatched.length} more
                  </span>
                )}
              </div>
            </div>
          )}

          {missingSkills.length > 0 && (
            <div className="ce-match-skill-row">
              <span className="ce-match-group-label is-missing">Missing:</span>
              <div className="ce-skill-chips">
                {visibleMissing.map((skill) => (
                  <span key={`x-${skill}`} className="ce-badge ce-badge-missing">
                    {skill}
                  </span>
                ))}
                {compact && missingSkills.length > visibleMissing.length && (
                  <span className="ce-badge ce-badge-neutral">
                    +{missingSkills.length - visibleMissing.length} more
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {explanation && <p className="ce-match-explanation">{explanation}</p>}
      </div>
    );
  }

  if (matchStatus === "profile_incomplete") {
    return (
      <div className="ce-match-panel is-notice" aria-label="Skill alignment status">
        <div className="ce-match-title">
          <Sparkles size={14} aria-hidden="true" />
          <span>Skill Alignment</span>
        </div>
        <p className="ce-match-notice-text">
          Add skills to your profile or resume to calculate your match score.
        </p>
      </div>
    );
  }

  return (
    <div className="ce-match-panel is-notice" aria-label="Skill alignment status">
      <div className="ce-match-title">
        <Sparkles size={14} aria-hidden="true" />
        <span>Skill Alignment</span>
      </div>
      <p className="ce-match-notice-text">
        Not enough skill information in this opportunity to calculate a reliable
        match.
      </p>
    </div>
  );
}

function getOpportunitySaveKey(opportunity) {
  const source = (opportunity.source || "Youth4work").trim().toLowerCase();
  const extId = String(opportunity.externalId || opportunity.id || "").trim();
  return `${source}::${extId}`;
}

function getApplicationSaveKey(app) {
  if (!app?.external_opportunity_id) return null;
  const source = (app.source || "Youth4work").trim().toLowerCase();
  return `${source}::${String(app.external_opportunity_id).trim()}`;
}

function OpportunityCard({
  opportunity,
  isSaved,
  isSaving,
  onToggleSave,
  onViewDetails,
}) {
  return (
    <article className="ce-opportunity-card">
      <div className="ce-card-top">
        <div className="ce-card-title-wrap">
          <h3>{opportunity.title}</h3>
          {opportunity.company && (
            <p className="ce-company-row">
              <Building2 size={14} aria-hidden="true" />
              <span>{opportunity.company}</span>
            </p>
          )}
        </div>

        <button
          type="button"
          className={`ce-save-btn ${isSaved ? "is-saved" : ""}`}
          aria-pressed={isSaved}
          disabled={isSaving}
          aria-label={
            isSaved
              ? `Remove ${opportunity.title} from saved opportunities`
              : `Save ${opportunity.title}`
          }
          onClick={() => onToggleSave(opportunity)}
        >
          {isSaving ? (
            <Loader2 size={16} className="ce-spin" />
          ) : isSaved ? (
            <BookmarkCheck size={16} />
          ) : (
            <Bookmark size={16} />
          )}
          <span>{isSaving ? "Saving..." : isSaved ? "Saved" : "Save"}</span>
        </button>
      </div>

      <div className="ce-meta-row">
        {opportunity.location && (
          <span className="ce-meta-item">
            <MapPin size={14} aria-hidden="true" />
            {opportunity.location}
          </span>
        )}
        {opportunity.workMode && (
          <span className="ce-badge ce-badge-blue">{opportunity.workMode}</span>
        )}
        {opportunity.opportunityType && (
          <span className="ce-badge ce-badge-lavender">
            {opportunity.opportunityType}
          </span>
        )}
        {opportunity.postedDate && (
          <span className="ce-meta-item">
            <Calendar size={13} aria-hidden="true" />
            {opportunity.postedDate}
          </span>
        )}
      </div>

      {opportunity.skills.length > 0 && (
        <div className="ce-skill-chips">
          {opportunity.skills.slice(0, 5).map((skill) => (
            <span key={skill} className="ce-badge ce-badge-neutral">
              {skill}
            </span>
          ))}
          {opportunity.skills.length > 5 && (
            <span className="ce-badge ce-badge-neutral">
              +{opportunity.skills.length - 5} more
            </span>
          )}
        </div>
      )}

      <div className="ce-card-footer">
        {opportunity.source ? (
          <span className="ce-source-tag">
            <Globe size={13} aria-hidden="true" />
            Source: {opportunity.source}
          </span>
        ) : (
          <span className="ce-source-tag" />
        )}

        <button
          type="button"
          className="ce-btn ce-btn-soft ce-btn-sm"
          onClick={() => onViewDetails(opportunity)}
        >
          <Eye size={14} aria-hidden="true" />
          View Details
        </button>
      </div>

      <SkillAlignmentPanel opportunity={opportunity} compact />
    </article>
  );
}

function OpportunityDetailsModal({
  opportunity,
  isSaved,
  isSaving,
  onToggleSave,
  onClose,
}) {
  useEffect(() => {
    if (!opportunity) return undefined;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [opportunity, onClose]);

  if (!opportunity) return null;

  return (
    <div
      className="ce-modal-backdrop cm-modal-backdrop-anim"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="ce-modal cm-modal-panel-anim"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ce-modal-title"
      >
        <div className="ce-modal-header">
          <div>
            <span className="ce-modal-eyebrow">OPPORTUNITY DETAILS</span>
            <h2 id="ce-modal-title">{opportunity.title}</h2>
            {opportunity.company && (
              <p className="ce-company-row">
                <Building2 size={15} aria-hidden="true" />
                <span>{opportunity.company}</span>
              </p>
            )}
          </div>
          <button
            type="button"
            className="ce-modal-close"
            aria-label="Close opportunity details"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="ce-modal-body">
          <div className="ce-meta-row">
            {opportunity.location && (
              <span className="ce-meta-item">
                <MapPin size={14} aria-hidden="true" />
                {opportunity.location}
              </span>
            )}
            {opportunity.workMode && (
              <span className="ce-badge ce-badge-blue">
                {opportunity.workMode}
              </span>
            )}
            {opportunity.opportunityType && (
              <span className="ce-badge ce-badge-lavender">
                {opportunity.opportunityType}
              </span>
            )}
            {opportunity.experienceYears && (
              <span className="ce-badge ce-badge-neutral">
                Experience: {opportunity.experienceYears} yrs
              </span>
            )}
            {opportunity.source && (
              <span className="ce-badge ce-badge-neutral">
                Source: {opportunity.source}
              </span>
            )}
          </div>

          <SkillAlignmentPanel opportunity={opportunity} />

          {opportunity.postedDate && (
            <div className="ce-modal-section">
              <h3>Posted Date</h3>
              <p>{opportunity.postedDate}</p>
            </div>
          )}

          {opportunity.skills.length > 0 && (
            <div className="ce-modal-section">
              <h3>Listed Skills</h3>
              <div className="ce-skill-chips">
                {opportunity.skills.map((skill) => (
                  <span key={skill} className="ce-badge ce-badge-lavender">
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="ce-modal-footer">
          <button
            type="button"
            className={`ce-save-btn ${isSaved ? "is-saved" : ""}`}
            aria-pressed={isSaved}
            disabled={isSaving}
            onClick={() => onToggleSave(opportunity)}
          >
            {isSaving ? (
              <Loader2 size={16} className="ce-spin" />
            ) : isSaved ? (
              <BookmarkCheck size={16} />
            ) : (
              <Bookmark size={16} />
            )}
            <span>
              {isSaving
                ? "Saving..."
                : isSaved
                ? "Saved in Tracker"
                : "Save Opportunity"}
            </span>
          </button>

          <div className="ce-modal-footer-right">
            {opportunity.sourceUrl && (
              <a
                href={opportunity.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ce-btn ce-btn-primary"
              >
                <span>
                  {opportunity.source
                    ? `Open on ${opportunity.source}`
                    : "Open Listing"}
                </span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              className="ce-btn ce-btn-secondary"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CareerExplorer() {
  const { session } = useAuth();
  const accessToken = session?.access_token ?? null;

  const [opportunities, setOpportunities] = useState([]);
  const [feedSource, setFeedSource] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Navigation & filter input state (typing does not trigger API calls)
  const [activeTab, setActiveTab] = useState("jobs");
  const [searchQuery, setSearchQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [country, setCountry] = useState("All Countries");
  const [locationQuery, setLocationQuery] = useState("");
  const [appliedCity, setAppliedCity] = useState("");
  const [workMode, setWorkMode] = useState("All Work Modes");
  const [opportunityType, setOpportunityType] = useState("All Types");
  const [showSavedOnly, setShowSavedOnly] = useState(false);

  // Backend-persisted saved opportunities map: saveKey -> application_id
  const [savedAppMap, setSavedAppMap] = useState(() => new Map());
  const [savingKey, setSavingKey] = useState(null);
  const [saveFeedback, setSaveFeedback] = useState(null);
  const [selectedOpportunity, setSelectedOpportunity] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadSavedApplications() {
      try {
        const apps = await getMyApplications({
          accessToken,
          signal: controller.signal,
        });
        if (cancelled) return;
        const nextMap = new Map();
        for (const app of apps) {
          const key = getApplicationSaveKey(app);
          if (key) {
            nextMap.set(key, app.id);
          }
        }
        setSavedAppMap(nextMap);
      } catch {
        // Keep explorer usable even if applications cannot be preloaded
      }
    }

    loadSavedApplications();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken]);

  const apiType = resolveYouth4workTypeParam(activeTab, workMode, opportunityType);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadOpportunities() {
      setLoading(true);
      setError("");
      try {
        const data = await getOpportunities(
          {
            query: appliedQuery || undefined,
            city: appliedCity || undefined,
            type: apiType,
            page,
          },
          {
            accessToken,
            signal: controller.signal,
          }
        );

        if (cancelled) return;

        const mapped = Array.isArray(data?.items)
          ? data.items.map(mapApiOpportunity)
          : [];
        setOpportunities(mapped);
        setFeedSource(data?.source || null);
        setHasMore(Boolean(data?.has_more));
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setOpportunities([]);
          setHasMore(false);
          setError(err.message || "Unable to load opportunities.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadOpportunities();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, appliedQuery, appliedCity, apiType, page, reloadNonce]);

  function handleSearchSubmit(event) {
    event.preventDefault();
    const nextQuery = searchQuery.trim();
    const nextCity = locationQuery.trim();
    const unchanged =
      nextQuery === appliedQuery && nextCity === appliedCity && page === 1;
    setAppliedQuery(nextQuery);
    setAppliedCity(nextCity);
    setPage(1);
    if (unchanged) {
      setReloadNonce((n) => n + 1);
    }
  }

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    appliedQuery !== "" ||
    country !== "All Countries" ||
    locationQuery.trim() !== "" ||
    appliedCity !== "" ||
    workMode !== "All Work Modes" ||
    opportunityType !== "All Types" ||
    showSavedOnly;

  function handleResetFilters() {
    setSearchQuery("");
    setAppliedQuery("");
    setCountry("All Countries");
    setLocationQuery("");
    setAppliedCity("");
    setWorkMode("All Work Modes");
    setOpportunityType("All Types");
    setShowSavedOnly(false);
    setPage(1);
  }

  async function handleToggleSave(opportunity) {
    const key = getOpportunitySaveKey(opportunity);
    if (savingKey === key) return;

    setSavingKey(key);
    setSaveFeedback(null);

    const existingAppId = savedAppMap.get(key);
    try {
      if (existingAppId) {
        await deleteApplication(existingAppId, { accessToken });
        setSavedAppMap((prev) => {
          const next = new Map(prev);
          next.delete(key);
          return next;
        });
        setSaveFeedback({
          type: "success",
          message: `Removed "${opportunity.title}" from your Application Tracker.`,
        });
      } else {
        const created = await createApplication(
          {
            external_opportunity_id: String(
              opportunity.externalId || opportunity.id
            ),
            source: opportunity.source || "Youth4work",
            source_url: opportunity.sourceUrl || null,
            title: opportunity.title,
            company: opportunity.company || null,
            location: opportunity.location || null,
            opportunity_type: opportunity.opportunityType || null,
            work_mode: opportunity.workMode || null,
            skills: opportunity.skills || [],
            status: "Saved",
          },
          { accessToken }
        );
        setSavedAppMap((prev) => {
          const next = new Map(prev);
          next.set(key, created.id);
          return next;
        });
        setSaveFeedback({
          type: "success",
          message: `Saved "${opportunity.title}" to your Application Tracker.`,
        });
      }
    } catch (err) {
      if (err.status === 409) {
        try {
          const apps = await getMyApplications({ accessToken });
          const nextMap = new Map();
          for (const app of apps) {
            const appKey = getApplicationSaveKey(app);
            if (appKey) nextMap.set(appKey, app.id);
          }
          setSavedAppMap(nextMap);
        } catch {
          // Ignore sync failure on 409
        }
        setSaveFeedback({
          type: "success",
          message: `"${opportunity.title}" is already saved in your Application Tracker.`,
        });
      } else {
        setSaveFeedback({
          type: "error",
          message: err.message || "Unable to update saved opportunity.",
        });
      }
    } finally {
      setSavingKey(null);
    }
  }

  const displayedOpportunities = useMemo(() => {
    return opportunities.filter((item) => {
      if (showSavedOnly && !savedAppMap.has(getOpportunitySaveKey(item))) {
        return false;
      }
      if (
        workMode !== "All Work Modes" &&
        workMode !== "Remote" &&
        (item.workMode || "").toLowerCase() !== workMode.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [opportunities, showSavedOnly, savedAppMap, workMode]);

  return (
    <div className="ce-page">
      {/* Page Header */}
      <header className="ce-hero">
        <div className="ce-hero-copy">
          <p className="ce-eyebrow">
            <Compass size={14} aria-hidden="true" />
            CAREER DEVELOPMENT
          </p>
          <h1>Career Explorer</h1>
          <p className="ce-hero-subtitle">
            Discover relevant jobs and internships, filter by location and work
            mode, and save opportunities to revisit as you prepare applications.
          </p>
        </div>

        <div className="ce-hero-meta">
          <div className="ce-saved-counter" title="Saved in your Application Tracker">
            <Bookmark size={16} aria-hidden="true" />
            <div>
              <strong>{savedAppMap.size}</strong>
              <span>Saved</span>
            </div>
          </div>
          {feedSource && (
            <span className="ce-source-status-pill">
              <Info size={14} aria-hidden="true" />
              Source: {feedSource}
            </span>
          )}
        </div>
      </header>

      {/* Tabs + Search + Filters */}
      <section className="ce-controls-card" aria-label="Search and filter opportunities">
        <div className="ce-controls-top">
          <div
            className="ce-tabs"
            role="tablist"
            aria-label="Opportunity categories"
          >
            <button
              type="button"
              role="tab"
              id="tab-jobs"
              aria-selected={activeTab === "jobs"}
              aria-controls="opportunities-panel"
              className={`ce-tab ${activeTab === "jobs" ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab("jobs");
                setPage(1);
              }}
            >
              <Briefcase size={15} aria-hidden="true" />
              <span>Jobs</span>
            </button>
            <button
              type="button"
              role="tab"
              id="tab-internships"
              aria-selected={activeTab === "internships"}
              aria-controls="opportunities-panel"
              className={`ce-tab ${
                activeTab === "internships" ? "is-active" : ""
              }`}
              onClick={() => {
                setActiveTab("internships");
                setPage(1);
              }}
            >
              <GraduationCap size={15} aria-hidden="true" />
              <span>Internships</span>
            </button>
          </div>

          <div className="ce-top-actions">
            <button
              type="button"
              className={`ce-toggle-saved ${showSavedOnly ? "is-active" : ""}`}
              aria-pressed={showSavedOnly}
              onClick={() => setShowSavedOnly((prev) => !prev)}
            >
              <Bookmark size={15} aria-hidden="true" />
              <span>Saved ({savedAppMap.size})</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                className="ce-btn ce-btn-secondary ce-btn-sm"
                onClick={handleResetFilters}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Search Form (explicit Search action avoids API calls while typing) */}
        <form className="ce-search-form" onSubmit={handleSearchSubmit}>
          <div className="ce-search-row">
            <div className="ce-search-wrap">
              <label htmlFor="ce-search-input" className="ce-sr-only">
                Search job titles, skills, and companies
              </label>
              <Search size={17} className="ce-search-icon" aria-hidden="true" />
              <input
                id="ce-search-input"
                type="search"
                className="ce-search-input"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder={`Search ${
                  activeTab === "internships" ? "internships" : "jobs"
                } by role title, skill, or company...`}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="ce-search-clear"
                  aria-label="Clear search query"
                  onClick={() => {
                    setSearchQuery("");
                    setAppliedQuery("");
                    setPage(1);
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <button
              type="submit"
              className="ce-btn ce-btn-primary ce-search-submit"
              disabled={loading}
            >
              <Search size={15} aria-hidden="true" />
              <span>Search</span>
            </button>
          </div>

          {/* Filter Controls */}
          <div className="ce-filters-grid">
            <div className="ce-filter-field">
              <label htmlFor="ce-country-filter">Country</label>
              <select
                id="ce-country-filter"
                value={country}
                onChange={(event) => setCountry(event.target.value)}
              >
                {COUNTRY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="ce-filter-field">
              <label htmlFor="ce-location-filter">City / Location</label>
              <input
                id="ce-location-filter"
                type="text"
                value={locationQuery}
                onChange={(event) => setLocationQuery(event.target.value)}
                placeholder="City (e.g., Mumbai, Bangalore)"
              />
            </div>

            <div className="ce-filter-field">
              <label htmlFor="ce-workmode-filter">Work Mode</label>
              <select
                id="ce-workmode-filter"
                value={workMode}
                onChange={(event) => {
                  setWorkMode(event.target.value);
                  setPage(1);
                }}
              >
                {WORK_MODE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="ce-filter-field">
              <label htmlFor="ce-type-filter">Opportunity Type</label>
              <select
                id="ce-type-filter"
                value={opportunityType}
                onChange={(event) => {
                  setOpportunityType(event.target.value);
                  setPage(1);
                }}
              >
                {OPPORTUNITY_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </section>

      {/* Results Panel */}
      <section
        id="opportunities-panel"
        role="tabpanel"
        aria-labelledby={activeTab === "jobs" ? "tab-jobs" : "tab-internships"}
        aria-busy={loading}
        className="ce-results-section"
      >
        <div className="ce-results-bar">
          <div className="ce-results-heading">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span>
              {activeTab === "internships" ? "Internships" : "Jobs"} • Page{" "}
              <strong>{page}</strong> •{" "}
              <strong>{displayedOpportunities.length}</strong>{" "}
              {displayedOpportunities.length === 1 ? "listing" : "listings"}
            </span>
          </div>
          <span className="ce-match-note">
            <Sparkles size={13} aria-hidden="true" />
            Skill Alignment reflects overlap with your profile, skills, and saved
            resume—not hiring probability.
          </span>
        </div>

        {saveFeedback && (
          <div
            className={`ce-save-banner ${
              saveFeedback.type === "error" ? "is-error" : "is-success"
            }`}
            role={saveFeedback.type === "error" ? "alert" : "status"}
          >
            <div className="ce-save-banner-text">
              {saveFeedback.type === "error" ? (
                <AlertCircle size={16} aria-hidden="true" />
              ) : (
                <CheckCircle2 size={16} aria-hidden="true" />
              )}
              <span>{saveFeedback.message}</span>
            </div>
            <button
              type="button"
              className="ce-banner-dismiss"
              aria-label="Dismiss notification"
              onClick={() => setSaveFeedback(null)}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="ce-listings-grid" role="status" aria-label="Loading opportunities">
            {[1, 2, 3, 4].map((slot) => (
              <div className="ce-skeleton-card" key={slot} aria-hidden="true">
                <div className="ce-skeleton-line is-title" />
                <div className="ce-skeleton-line is-sub" />
                <div className="ce-skeleton-pills">
                  <span className="ce-skeleton-pill" />
                  <span className="ce-skeleton-pill" />
                </div>
                <div className="ce-skeleton-line is-bar" />
              </div>
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="ce-state-card ce-error-card" role="alert">
            <span className="ce-state-icon is-error">
              <AlertCircle size={24} aria-hidden="true" />
            </span>
            <h2>Unable to Load Opportunities</h2>
            <p>{error}</p>
            <button
              type="button"
              className="ce-btn ce-btn-secondary"
              onClick={() => setReloadNonce((n) => n + 1)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && displayedOpportunities.length === 0 && (
          <div className="ce-state-card">
            <span className="ce-state-icon">
              <Compass size={26} aria-hidden="true" />
            </span>
            <h2>
              {showSavedOnly
                ? "No Saved Opportunities on This Page"
                : `No ${
                    activeTab === "internships" ? "Internships" : "Jobs"
                  } Found`}
            </h2>
            <p>
              {showSavedOnly
                ? "Opportunities you bookmark will appear here for quick review."
                : "Try broadening your search keywords, changing the city, or resetting the active filters."}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                className="ce-btn ce-btn-secondary"
                onClick={handleResetFilters}
              >
                <RotateCcw size={14} aria-hidden="true" />
                Reset Filters
              </button>
            )}
          </div>
        )}

        {/* Opportunity Listing Cards */}
        {!loading && !error && displayedOpportunities.length > 0 && (
          <>
            <div className="ce-listings-grid">
              {displayedOpportunities.map((opportunity) => {
                const saveKey = getOpportunitySaveKey(opportunity);
                return (
                  <OpportunityCard
                    key={opportunity.id}
                    opportunity={opportunity}
                    isSaved={savedAppMap.has(saveKey)}
                    isSaving={savingKey === saveKey}
                    onToggleSave={handleToggleSave}
                    onViewDetails={setSelectedOpportunity}
                  />
                );
              })}
            </div>

            <div className="ce-pagination">
              <button
                type="button"
                className="ce-btn ce-btn-secondary ce-btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={15} aria-hidden="true" />
                Previous
              </button>
              <span className="ce-page-indicator">Page {page}</span>
              <button
                type="button"
                className="ce-btn ce-btn-secondary ce-btn-sm"
                disabled={!hasMore || page >= 50}
                onClick={() => setPage((p) => Math.min(50, p + 1))}
              >
                Next
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </section>

      {/* Opportunity Details Modal */}
      <OpportunityDetailsModal
        opportunity={selectedOpportunity}
        isSaved={
          selectedOpportunity
            ? savedAppMap.has(getOpportunitySaveKey(selectedOpportunity))
            : false
        }
        isSaving={
          selectedOpportunity
            ? savingKey === getOpportunitySaveKey(selectedOpportunity)
            : false
        }
        onToggleSave={handleToggleSave}
        onClose={() => setSelectedOpportunity(null)}
      />
    </div>
  );
}

export default CareerExplorer;
