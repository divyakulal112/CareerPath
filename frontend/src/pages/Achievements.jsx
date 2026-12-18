import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  Award,
  Briefcase,
  CheckCircle2,
  Compass,
  FileText,
  Lock,
  Mic,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
  UserCheck,
} from "lucide-react";
import {
  AnimatedCounter,
  ProgressRing,
  SpotlightCard,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { getMyAchievements } from "../services/api";
import "../styles/achievements.css";

const CATEGORY_FILTERS = [
  "All",
  "Profile",
  "Skills",
  "Roadmap",
  "Resume",
  "Applications",
  "Interviews",
];

const CATEGORY_ICONS = {
  Profile: UserCheck,
  Skills: Sparkles,
  Roadmap: Target,
  Resume: FileText,
  Applications: Briefcase,
  Interviews: Mic,
};

function formatUnlockDate(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function AchievementCard({ item }) {
  const CategoryIcon = CATEGORY_ICONS[item.category] || Award;
  const unlockedDate = formatUnlockDate(item.unlocked_at);

  return (
    <article
      className={`ach-card ${item.unlocked ? "is-unlocked" : "is-locked"}`}
    >
      <div className="ach-card-top">
        <div
          className={`ach-icon-wrap ${item.unlocked ? "is-unlocked" : "is-locked"}`}
          aria-hidden="true"
        >
          <CategoryIcon size={20} />
        </div>
        <div className="ach-card-badges">
          <span className="ach-category-pill">{item.category}</span>
          {item.unlocked ? (
            <span className="ach-status-pill is-unlocked">
              <CheckCircle2 size={13} aria-hidden="true" />
              Unlocked
            </span>
          ) : (
            <span className="ach-status-pill is-locked">
              <Lock size={12} aria-hidden="true" />
              In Progress
            </span>
          )}
        </div>
      </div>

      <div className="ach-card-body">
        <h3>{item.title}</h3>
        <p>{item.description}</p>
      </div>

      <div className="ach-card-footer">
        {item.unlocked ? (
          <div className="ach-unlocked-meta">
            <Trophy size={14} aria-hidden="true" />
            <span>
              {unlockedDate ? `Unlocked on ${unlockedDate}` : "Milestone unlocked"}
            </span>
          </div>
        ) : (
          <div className="ach-progress-block">
            <div className="ach-progress-row">
              <span>
                {item.current_value} / {item.target_value} completed
              </span>
              <strong>{item.progress_percent}%</strong>
            </div>
            <div
              className="ach-progress-track"
              role="progressbar"
              aria-label={`${item.title} progress`}
              aria-valuenow={item.progress_percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="ach-progress-fill"
                style={{ width: `${item.progress_percent}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

function Achievements() {
  const auth = useAuth();
  const accessToken = auth?.session?.access_token ?? null;

  const [payload, setPayload] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadAchievements() {
      setLoading(true);
      setError("");
      try {
        const data = await getMyAchievements({
          accessToken,
          signal: controller.signal,
        });
        if (!cancelled) {
          setPayload(data);
        }
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setError(err.message || "Unable to load achievements.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadAchievements();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  const summary = payload?.summary || {
    total_count: 0,
    unlocked_count: 0,
    in_progress_count: 0,
    completion_percent: 0,
    newly_unlocked_count: 0,
  };

  const allItems = payload?.all_achievements || [];
  const filteredItems =
    selectedCategory === "All"
      ? allItems
      : allItems.filter((item) => item.category === selectedCategory);

  const unlockedFiltered = filteredItems.filter((item) => item.unlocked);
  const inProgressFiltered = filteredItems.filter((item) => !item.unlocked);

  return (
    <div className="ach-page">
      <header className="ach-header">
        <div>
          <p className="eyebrow">MY ACTIVITY</p>
          <h1>Achievements &amp; Milestones</h1>
          <p className="ach-subtitle">
            Track verified milestones earned from your profile, skills, learning
            roadmap, resume, applications, and mock interviews.
          </p>
        </div>
        <button
          type="button"
          className="ach-refresh-btn"
          onClick={() => setReloadNonce((n) => n + 1)}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? "ach-spin" : ""} />
          Refresh
        </button>
      </header>

      {error && (
        <div className="ach-alert is-error" role="alert">
          <div className="ach-alert-content">
            <AlertCircle size={17} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="ach-retry-btn"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <section className="ach-summary-grid" aria-label="Achievement summary">
        <SpotlightCard interactive className="ach-summary-card cm-stagger" style={{ "--stagger-index": 0 }}>
          <span className="ach-summary-icon is-lavender" aria-hidden="true">
            <Trophy size={19} />
          </span>
          <div>
            <p>Unlocked</p>
            <h2>
              {loading ? "…" : <AnimatedCounter value={summary.unlocked_count} />}
            </h2>
            <small>Milestones achieved</small>
          </div>
        </SpotlightCard>

        <SpotlightCard interactive className="ach-summary-card cm-stagger" style={{ "--stagger-index": 1 }}>
          <span className="ach-summary-icon is-blue" aria-hidden="true">
            <Award size={19} />
          </span>
          <div>
            <p>Total Available</p>
            <h2>
              {loading ? "…" : <AnimatedCounter value={summary.total_count} />}
            </h2>
            <small>{loading ? "Loading..." : `${summary.in_progress_count} in progress`}</small>
          </div>
        </SpotlightCard>

        <SpotlightCard interactive className="ach-summary-card ach-summary-progress cm-stagger" style={{ "--stagger-index": 2 }}>
          <div className="ach-ring-row">
            <ProgressRing
              value={summary.completion_percent}
              loading={loading}
              size={66}
              strokeWidth={6}
              tone="amber"
              ariaLabel={`Overall achievements completion ${summary.completion_percent} percent`}
            />
            <div className="ach-ring-meta">
              <div className="ach-summary-progress-top">
                <p>Overall Progress</p>
                <strong>
                  {loading ? "…" : <AnimatedCounter value={summary.completion_percent} suffix="%" />}
                </strong>
              </div>
              <small>
                {loading
                  ? "Calculating milestones from your activity..."
                  : `${summary.unlocked_count} of ${summary.total_count} milestones completed`}
              </small>
            </div>
          </div>
        </SpotlightCard>
      </section>

      {/* Category Filters */}
      <nav className="ach-filter-bar" aria-label="Filter achievements by category">
        {CATEGORY_FILTERS.map((category) => (
          <button
            key={category}
            type="button"
            className={`ach-filter-chip ${
              selectedCategory === category ? "is-active" : ""
            }`}
            onClick={() => setSelectedCategory(category)}
          >
            {category}
          </button>
        ))}
      </nav>

      {loading ? (
        <section className="ach-grid" aria-label="Loading achievements">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="ach-skeleton-card" />
          ))}
        </section>
      ) : (
        <>
          {/* Empty State when 0 unlocked overall */}
          {summary.unlocked_count === 0 && selectedCategory === "All" && (
            <section className="ach-empty-banner">
              <div className="ach-empty-icon" aria-hidden="true">
                <Compass size={22} />
              </div>
              <div>
                <h3>No milestones unlocked yet</h3>
                <p>
                  Complete your profile, add skills, finish roadmap tasks, or
                  complete a mock interview to unlock your first milestone.
                </p>
              </div>
              <Link to="/profile" className="ach-empty-cta">
                Complete Profile
              </Link>
            </section>
          )}

          {/* Unlocked Section */}
          {unlockedFiltered.length > 0 && (
            <section className="ach-section" aria-label="Unlocked achievements">
              <div className="ach-section-head">
                <h2>Unlocked Achievements</h2>
                <span className="ach-count-pill">{unlockedFiltered.length}</span>
              </div>
              <div className="ach-grid">
                {unlockedFiltered.map((item) => (
                  <AchievementCard key={item.achievement_key} item={item} />
                ))}
              </div>
            </section>
          )}

          {/* In Progress Section */}
          {inProgressFiltered.length > 0 && (
            <section className="ach-section" aria-label="In-progress achievements">
              <div className="ach-section-head">
                <h2>In Progress</h2>
                <span className="ach-count-pill is-neutral">
                  {inProgressFiltered.length}
                </span>
              </div>
              <div className="ach-grid">
                {inProgressFiltered.map((item) => (
                  <AchievementCard key={item.achievement_key} item={item} />
                ))}
              </div>
            </section>
          )}

          {filteredItems.length === 0 && !error && (
            <section className="ach-empty-banner">
              <div>
                <h3>No achievements in this category</h3>
                <p>Try selecting another category filter to view your milestones.</p>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default Achievements;
