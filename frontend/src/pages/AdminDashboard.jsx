import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  Briefcase,
  CheckCircle2,
  GraduationCap,
  Mic,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import {
  AnimatedCounter,
  InteractiveBarChart,
  ProgressRing,
  RevealSection,
  SpotlightCard,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { getAdminOverview, getAdminPlacements } from "../services/api";

export default function AdminDashboard() {
  const auth = useAuth();
  const user = auth?.user ?? null;
  const accessToken = auth?.session?.access_token ?? null;

  const [overview, setOverview] = useState(null);
  const [placements, setPlacements] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadAdminData() {
      setLoading(true);
      setError("");

      const [overviewRes, placementsRes] = await Promise.allSettled([
        getAdminOverview({ accessToken, signal: controller.signal }),
        getAdminPlacements({ accessToken, signal: controller.signal }),
      ]);

      if (cancelled || controller.signal.aborted) {
        return;
      }

      if (overviewRes.status === "fulfilled") {
        setOverview(overviewRes.value || null);
      } else {
        setOverview(null);
        setError(
          overviewRes.reason?.message ||
            "Unable to load administrator overview."
        );
      }

      if (placementsRes.status === "fulfilled") {
        setPlacements(placementsRes.value || null);
      } else {
        setPlacements(null);
      }

      setLoading(false);
    }

    loadAdminData();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  const kpiCards = [
    {
      label: "Total Students",
      numericValue: Number(overview?.total_students ?? 0),
      suffix: "",
      meta: loading
        ? "Loading..."
        : `${overview?.profiles_completed ?? 0} complete profiles`,
      icon: Users,
      tone: "is-amber",
    },
    {
      label: "Active Students",
      numericValue: Number(overview?.students_with_skills ?? 0),
      suffix: "",
      meta: loading
        ? "Loading..."
        : `${overview?.students_with_resumes ?? 0} with resumes`,
      icon: UserCheck,
      tone: "is-blue",
    },
    {
      label: "Avg. Profile Completion",
      numericValue: Number(overview?.average_profile_completion_pct ?? 0),
      suffix: "%",
      meta: loading
        ? "Loading..."
        : `${overview?.overall_roadmap_progress_pct ?? 0}% roadmap progress`,
      icon: CheckCircle2,
      tone: "is-emerald",
    },
    {
      label: "Total Applications",
      numericValue: Number(overview?.total_applications ?? 0),
      suffix: "",
      meta: loading
        ? "Loading..."
        : `${overview?.submitted_applications ?? 0} submitted`,
      icon: Briefcase,
      tone: "is-blue",
    },
    {
      label: "Completed Interviews",
      numericValue: Number(overview?.completed_mock_interviews ?? 0),
      suffix: "",
      meta: loading
        ? "Loading..."
        : `${overview?.interviews_count ?? 0} in interview stage`,
      icon: Mic,
      tone: "is-amber",
    },
    {
      label: "Placement Offers",
      numericValue: Number(overview?.offers_count ?? 0),
      suffix: "",
      meta: loading
        ? "Loading..."
        : `${overview?.total_achievements_unlocked ?? 0} milestones earned`,
      icon: Award,
      tone: "is-emerald",
    },
  ];

  const funnel = placements?.funnel || null;
  const cohorts = Array.isArray(placements?.cohorts) ? placements.cohorts : [];

  const funnelChartData = useMemo(() => {
    if (!funnel || Number(funnel.total_applications || 0) === 0) return [];
    return [
      { label: "Saved", value: Number(funnel.saved || 0), tone: "neutral" },
      { label: "Applied", value: Number(funnel.applied || 0), tone: "blue" },
      { label: "Interview", value: Number(funnel.interview || 0), tone: "amber" },
      { label: "Offer", value: Number(funnel.offer || 0), tone: "emerald" },
      { label: "Rejected", value: Number(funnel.rejected || 0), tone: "rose" },
      { label: "Withdrawn", value: Number(funnel.withdrawn || 0), tone: "neutral" },
    ].filter((item) => item.value > 0);
  }, [funnel]);

  const engagementChartData = useMemo(() => {
    if (!overview || Number(overview.total_students || 0) === 0) return [];
    return [
      {
        label: "Profiles",
        value: Number(overview.profiles_completed || 0),
        tone: "amber",
        hint: `${overview.profiles_completed || 0} completed student profiles`,
      },
      {
        label: "Skills",
        value: Number(overview.students_with_skills || 0),
        tone: "blue",
        hint: `${overview.students_with_skills || 0} students with tracked skills`,
      },
      {
        label: "Resumes",
        value: Number(overview.students_with_resumes || 0),
        tone: "emerald",
        hint: `${overview.students_with_resumes || 0} students with saved resumes`,
      },
      {
        label: "Interviews",
        value: Number(overview.completed_mock_interviews || 0),
        tone: "amber",
        hint: `${overview.completed_mock_interviews || 0} completed mock interviews`,
      },
      {
        label: "Offers",
        value: Number(overview.offers_count || 0),
        tone: "emerald",
        hint: `${overview.offers_count || 0} placement offers recorded`,
      },
    ];
  }, [overview]);

  const avgProfilePct = overview?.average_profile_completion_pct ?? null;
  const roadmapPct = overview?.overall_roadmap_progress_pct ?? null;

  return (
    <div className="admin-page">
      {/* Row 1: Asymmetrical Bento Admin Hero */}
      <section className="admin-bento-hero">
        <SpotlightCard className="admin-hero">
          <div className="admin-hero-text">
            <p className="eyebrow">COLLEGE ADMINISTRATOR PORTAL</p>
            <h1>Administration Dashboard</h1>
            <p className="admin-page-subtitle">
              {user?.email
                ? `Signed in as ${user.email}. Live institutional readiness, placement funnels, and cohort metrics synced from CareerMind.`
                : "Live institutional readiness, placement funnels, and cohort metrics synced from CareerMind."}
            </p>
            <div className="admin-hero-actions">
              <div className="admin-verified-card">
                <span className="admin-verified-icon" aria-hidden="true">
                  <ShieldCheck size={16} />
                </span>
                <div>
                  <strong>Verified Administrator</strong>
                  <span>Live Supabase data</span>
                </div>
              </div>
              <button
                type="button"
                className="admin-refresh-btn"
                onClick={() => setReloadNonce((n) => n + 1)}
                disabled={loading}
              >
                <RefreshCw size={14} className={loading ? "admin-spin" : ""} />
                Refresh
              </button>
            </div>
          </div>
        </SpotlightCard>

        <SpotlightCard className="admin-readiness-card">
          <ProgressRing
            value={avgProfilePct ?? 0}
            valueText={avgProfilePct === null ? "—" : null}
            loading={loading}
            size={108}
            strokeWidth={8}
            tone="amber"
            label="AVG PROFILE"
            ariaLabel={
              avgProfilePct === null
                ? "Average student profile completion unavailable"
                : `Average student profile completion ${avgProfilePct} percent`
            }
          />
          <div className="admin-readiness-meta">
            <p className="eyebrow">INSTITUTION READINESS</p>
            <ul className="admin-readiness-list">
              <li>
                <span>Roadmap Avg</span>
                <strong>
                  {loading || roadmapPct === null ? "—" : `${roadmapPct}%`}
                </strong>
              </li>
              <li>
                <span>Complete Profiles</span>
                <strong>
                  {loading ? "—" : `${overview?.profiles_completed ?? 0}`}
                </strong>
              </li>
              <li>
                <span>Active Resumes</span>
                <strong>
                  {loading ? "—" : `${overview?.students_with_resumes ?? 0}`}
                </strong>
              </li>
            </ul>
          </div>
        </SpotlightCard>
      </section>

      {error && (
        <div className="admin-alert is-error" role="alert">
          <div className="admin-alert-body">
            <AlertCircle size={17} aria-hidden="true" />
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

      {/* Row 2: 6 Staggered KPI Cards with AnimatedCounter */}
      <section
        className="admin-kpi-grid"
        aria-label="Institutional summary metrics"
      >
        {loading
          ? [1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="admin-kpi-skeleton" />
            ))
          : kpiCards.map((card, idx) => {
              const IconComponent = card.icon;
              return (
                <SpotlightCard
                  key={card.label}
                  interactive
                  className="admin-kpi-card cm-stagger"
                  style={{ "--stagger-index": idx }}
                >
                  <span
                    className={`admin-kpi-icon ${card.tone}`}
                    aria-hidden="true"
                  >
                    <IconComponent size={18} />
                  </span>
                  <div className="admin-kpi-body">
                    <p>{card.label}</p>
                    <h2>
                      <AnimatedCounter
                        value={card.numericValue}
                        suffix={card.suffix}
                      />
                    </h2>
                    <span>{card.meta}</span>
                  </div>
                </SpotlightCard>
              );
            })}
      </section>

      {/* Row 3: Interactive Placement Funnel + Student Activity Visualization */}
      <section className="admin-data-grid">
        <SpotlightCard as="article" className="admin-panel">
          <div className="admin-panel-head">
            <div>
              <span className="admin-panel-eyebrow">
                <BarChart3 size={13} aria-hidden="true" />
                PLACEMENT FUNNEL
              </span>
              <h2>Placement Status Summary</h2>
              <p>
                {funnel
                  ? `${funnel.unique_applicants} active applicant${
                      funnel.unique_applicants === 1 ? "" : "s"
                    } across ${funnel.total_applications} tracked application${
                      funnel.total_applications === 1 ? "" : "s"
                    }`
                  : "Application pipeline across students"}
              </p>
            </div>
            <Link to="/admin/placements" className="admin-panel-link">
              Placement Management
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="admin-panel-skeleton" />
          ) : (
            <InteractiveBarChart
              data={funnelChartData}
              orientation="horizontal"
              emptyText="No student applications have been tracked yet."
            />
          )}
        </SpotlightCard>

        <SpotlightCard as="article" className="admin-panel">
          <div className="admin-panel-head">
            <div>
              <span className="admin-panel-eyebrow">
                <Activity size={13} aria-hidden="true" />
                STUDENT ENGAGEMENT
              </span>
              <h2>Institutional Activity</h2>
              <p>Active adoption across profiles, skills, resumes, and interviews</p>
            </div>
            <Link to="/admin/students" className="admin-panel-link">
              Student Directory
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="admin-panel-skeleton" />
          ) : (
            <InteractiveBarChart
              data={engagementChartData}
              orientation="vertical"
              height={165}
              emptyText="No student activity recorded yet."
            />
          )}
        </SpotlightCard>
      </section>

      {/* Row 4: Cohort Readiness Table */}
      <RevealSection>
        <SpotlightCard as="article" className="admin-panel">
          <div className="admin-panel-head">
            <div>
              <span className="admin-panel-eyebrow">
                <GraduationCap size={13} aria-hidden="true" />
                COHORT ANALYTICS
              </span>
              <h2>Cohort Overview</h2>
              <p>Student readiness grouped by course and graduation year</p>
            </div>
            <Link to="/admin/students" className="admin-panel-link">
              Manage Students
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="admin-panel-skeleton" />
          ) : cohorts.length === 0 ? (
            <div className="admin-inline-empty">
              No student profiles have been created yet.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Batch</th>
                    <th>Students</th>
                    <th>Avg. Profile</th>
                    <th>Resumes</th>
                    <th>Offers</th>
                  </tr>
                </thead>
                <tbody>
                  {cohorts.map((cohort) => (
                    <tr
                      key={`${cohort.course}-${cohort.graduation_year ?? "na"}`}
                    >
                      <td>
                        <strong>{cohort.course}</strong>
                      </td>
                      <td>{cohort.graduation_year ?? "—"}</td>
                      <td>{cohort.student_count}</td>
                      <td>
                        <div className="admin-table-bar-cell">
                          <div className="admin-table-bar-track">
                            <div
                              className="admin-table-bar-fill"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Number(cohort.avg_profile_completion_pct || 0)
                                )}%`,
                              }}
                            />
                          </div>
                          <span>{cohort.avg_profile_completion_pct}%</span>
                        </div>
                      </td>
                      <td>{cohort.students_with_resume}</td>
                      <td>
                        <span className="admin-offer-pill">
                          {cohort.offers_count}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SpotlightCard>
      </RevealSection>
    </div>
  );
}
