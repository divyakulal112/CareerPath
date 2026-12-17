import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Briefcase,
  CheckCircle2,
  Mic,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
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
      value: loading ? "—" : String(overview?.total_students ?? 0),
      meta: loading
        ? "Loading..."
        : `${overview?.profiles_completed ?? 0} complete profiles`,
      icon: Users,
      tone: "is-lavender",
    },
    {
      label: "Active Students",
      value: loading ? "—" : String(overview?.students_with_skills ?? 0),
      meta: loading
        ? "Loading..."
        : `${overview?.students_with_resumes ?? 0} with resumes`,
      icon: UserCheck,
      tone: "is-blue",
    },
    {
      label: "Avg. Profile Completion",
      value: loading
        ? "—"
        : `${overview?.average_profile_completion_pct ?? 0}%`,
      meta: loading
        ? "Loading..."
        : `${overview?.overall_roadmap_progress_pct ?? 0}% roadmap progress`,
      icon: CheckCircle2,
      tone: "is-lavender",
    },
    {
      label: "Total Applications",
      value: loading ? "—" : String(overview?.total_applications ?? 0),
      meta: loading
        ? "Loading..."
        : `${overview?.submitted_applications ?? 0} submitted`,
      icon: Briefcase,
      tone: "is-blue",
    },
    {
      label: "Completed Interviews",
      value: loading ? "—" : String(overview?.completed_mock_interviews ?? 0),
      meta: loading
        ? "Loading..."
        : `${overview?.interviews_count ?? 0} in interview stage`,
      icon: Mic,
      tone: "is-lavender",
    },
    {
      label: "Placement Offers",
      value: loading ? "—" : String(overview?.offers_count ?? 0),
      meta: loading
        ? "Loading..."
        : `${overview?.total_achievements_unlocked ?? 0} milestones earned`,
      icon: Award,
      tone: "is-blue",
    },
  ];

  const funnel = placements?.funnel || null;
  const cohorts = Array.isArray(placements?.cohorts) ? placements.cohorts : [];

  const funnelRows = funnel
    ? [
        { label: "Saved", count: funnel.saved },
        { label: "Applied", count: funnel.applied },
        { label: "Interview", count: funnel.interview },
        { label: "Offer", count: funnel.offer },
        { label: "Rejected", count: funnel.rejected },
        { label: "Withdrawn", count: funnel.withdrawn },
      ]
    : [];

  return (
    <div className="admin-page">
      {/* Header */}
      <section className="admin-hero">
        <div className="admin-hero-text">
          <p className="eyebrow">COLLEGE ADMINISTRATOR PORTAL</p>
          <h1>Administration Dashboard</h1>
          <p className="admin-page-subtitle">
            {user?.email
              ? `Signed in as ${user.email}. Live institutional readiness and placement metrics synced from CareerMind.`
              : "Live institutional readiness and placement metrics synced from CareerMind."}
          </p>
        </div>

        <div className="admin-hero-right">
          <div className="admin-verified-card">
            <span className="admin-verified-icon" aria-hidden="true">
              <ShieldCheck size={17} />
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

      {/* 6 Essential Summary Cards */}
      <section className="admin-kpi-grid" aria-label="Institutional summary metrics">
        {loading
          ? [1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="admin-kpi-skeleton" />
            ))
          : kpiCards.map((card) => {
              const IconComponent = card.icon;
              return (
                <article key={card.label} className="admin-kpi-card">
                  <span
                    className={`admin-kpi-icon ${card.tone}`}
                    aria-hidden="true"
                  >
                    <IconComponent size={18} />
                  </span>
                  <div className="admin-kpi-body">
                    <p>{card.label}</p>
                    <h2>{card.value}</h2>
                    <span>{card.meta}</span>
                  </div>
                </article>
              );
            })}
      </section>

      {/* Placement Status Summary & Cohort Overview */}
      <section className="admin-data-grid">
        {/* Placement Status Summary */}
        <article className="admin-panel">
          <div className="admin-panel-head">
            <div>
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
          ) : !funnel || funnel.total_applications === 0 ? (
            <div className="admin-inline-empty">
              No student applications have been tracked yet.
            </div>
          ) : (
            <div className="admin-funnel-grid">
              {funnelRows.map((row) => (
                <div key={row.label} className="admin-funnel-cell">
                  <span>{row.label}</span>
                  <strong>{row.count}</strong>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Cohort Overview */}
        <article className="admin-panel">
          <div className="admin-panel-head">
            <div>
              <h2>Cohort Overview</h2>
              <p>Student readiness grouped by course and graduation year</p>
            </div>
            <Link to="/admin/students" className="admin-panel-link">
              Student Management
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
                      <td>{cohort.avg_profile_completion_pct}%</td>
                      <td>{cohort.students_with_resume}</td>
                      <td>{cohort.offers_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
