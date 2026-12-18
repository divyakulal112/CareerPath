import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Award,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileText,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getMyAchievements,
  getMyApplications,
  getMyGoals,
  getMyProfile,
  getMyResumes,
  getMyRoadmapTasks,
  getMySkills,
} from "../services/api";
import {
  calculateRoadmapProgress,
  mapApiGoalToUi,
  mapApiTaskToUi,
} from "../utils/careerGoalsStorage";
import {
  formatDisplayDate,
  getDaysUntil,
  getRoadmapPreview,
  getTodayIsoDate,
  getUpcomingGoalDeadlines,
  normalizeIsoDate,
} from "../utils/dashboardInsights";
import {
  getProfileCompletion,
  mapApiProfileToForm,
} from "../utils/profileStorage";
import "../styles/dashboardMinimal.css";

function getTimeBasedGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getStudentDisplayName(user, profile) {
  const fromProfile = profile?.full_name?.trim();
  if (fromProfile) return fromProfile.split(/\s+/)[0];
  const fromMetadata =
    user?.user_metadata?.full_name?.trim() || user?.user_metadata?.name?.trim();
  if (fromMetadata) return fromMetadata.split(/\s+/)[0];
  if (user?.email) return user.email.split("@")[0];
  return "there";
}

function getUpcomingApplicationDeadlines(applications, todayIso) {
  return (applications || [])
    .filter(
      (app) =>
        app.deadline_date &&
        ["Saved", "Applied", "Interview"].includes(app.status || "Saved")
    )
    .map((app) => {
      const dateIso = normalizeIsoDate(String(app.deadline_date));
      const daysLeft = dateIso ? getDaysUntil(dateIso, todayIso) : null;
      return {
        id: `app-${app.id}`,
        title: app.title,
        subtitle: app.company
          ? `${app.company} · Application deadline`
          : "Application deadline",
        dateIso,
        daysLeft,
        to: "/applications",
      };
    })
    .filter(
      (item) =>
        item.dateIso !== null &&
        item.daysLeft !== null &&
        item.daysLeft >= 0 &&
        item.daysLeft <= 30
    );
}

function formatRelativeTimestamp(isoTimestamp) {
  if (!isoTimestamp) return "";
  const ms = Date.parse(isoTimestamp);
  if (Number.isNaN(ms)) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
  }).format(new Date(ms));
}

function buildRecentActivity({ applications, resumes, achievementsData }) {
  const items = [];

  for (const app of applications || []) {
    const ts = app.updated_at || app.created_at;
    const ms = ts ? Date.parse(ts) : NaN;
    if (!Number.isNaN(ms)) {
      items.push({
        id: `act-app-${app.id}`,
        title: app.title || "Job application",
        meta: [app.company, app.status || "Saved"].filter(Boolean).join(" · "),
        timestamp: ts,
        ms,
        icon: Briefcase,
        tone: "is-blue",
        to: "/applications",
      });
    }
  }

  for (const resume of resumes || []) {
    const ts = resume.updated_at || resume.created_at;
    const ms = ts ? Date.parse(ts) : NaN;
    if (!Number.isNaN(ms)) {
      items.push({
        id: `act-res-${resume.id}`,
        title: resume.title || "Saved resume",
        meta: "Resume updated",
        timestamp: ts,
        ms,
        icon: FileText,
        tone: "is-lavender",
        to: "/resume",
      });
    }
  }

  const unlockedList = Array.isArray(achievementsData?.achievements)
    ? achievementsData.achievements.filter((a) => a.unlocked && a.unlocked_at)
    : [];
  for (const ach of unlockedList) {
    const ms = Date.parse(ach.unlocked_at);
    if (!Number.isNaN(ms)) {
      items.push({
        id: `act-ach-${ach.code || ach.id || ach.title}`,
        title: ach.title || "Milestone unlocked",
        meta: "Achievement unlocked",
        timestamp: ach.unlocked_at,
        ms,
        icon: Award,
        tone: "is-emerald",
        to: "/achievements",
      });
    }
  }

  return items.sort((a, b) => b.ms - a.ms).slice(0, 4);
}

function Dashboard() {
  const auth = useAuth();
  const user = auth?.user ?? null;
  const accessToken = auth?.session?.access_token ?? null;

  const [todayIso] = useState(() => getTodayIsoDate());
  const [greeting] = useState(() => getTimeBasedGreeting());
  const [reloadNonce, setReloadNonce] = useState(0);

  const [profile, setProfile] = useState(null);
  const [skills, setSkills] = useState([]);
  const [goals, setGoals] = useState([]);
  const [roadmapTasks, setRoadmapTasks] = useState([]);
  const [applications, setApplications] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [achievementsData, setAchievementsData] = useState(null);

  const [loading, setLoading] = useState(() => Boolean(accessToken));
  const [loadWarning, setLoadWarning] = useState("");

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function loadOverview() {
      setLoading(true);
      setLoadWarning("");

      const results = await Promise.allSettled([
        getMyProfile(accessToken, { signal: controller.signal }),
        getMySkills(accessToken, { signal: controller.signal }),
        getMyGoals(accessToken, { signal: controller.signal }),
        getMyRoadmapTasks(accessToken, { signal: controller.signal }),
        getMyApplications({ accessToken, signal: controller.signal }),
        getMyResumes(accessToken, { signal: controller.signal }),
        getMyAchievements({ accessToken, signal: controller.signal }),
      ]);

      if (cancelled || controller.signal.aborted) {
        return;
      }

      const [
        profileRes,
        skillsRes,
        goalsRes,
        tasksRes,
        appsRes,
        resumesRes,
        achievementsRes,
      ] = results;

      const failed = [];

      if (profileRes.status === "fulfilled") {
        setProfile(profileRes.value);
      } else {
        setProfile(null);
        failed.push("profile");
      }

      if (skillsRes.status === "fulfilled") {
        setSkills(Array.isArray(skillsRes.value) ? skillsRes.value : []);
      } else {
        setSkills([]);
        failed.push("skills");
      }

      if (goalsRes.status === "fulfilled") {
        const rawGoals = Array.isArray(goalsRes.value) ? goalsRes.value : [];
        setGoals(rawGoals.map(mapApiGoalToUi));
      } else {
        setGoals([]);
        failed.push("career goals");
      }

      if (tasksRes.status === "fulfilled") {
        const rawTasks = Array.isArray(tasksRes.value) ? tasksRes.value : [];
        setRoadmapTasks(rawTasks.map(mapApiTaskToUi));
      } else {
        setRoadmapTasks([]);
        failed.push("roadmap");
      }

      if (appsRes.status === "fulfilled") {
        setApplications(Array.isArray(appsRes.value) ? appsRes.value : []);
      } else {
        setApplications([]);
        failed.push("applications");
      }

      if (resumesRes.status === "fulfilled") {
        setResumes(Array.isArray(resumesRes.value) ? resumesRes.value : []);
      } else {
        setResumes([]);
      }

      if (achievementsRes.status === "fulfilled") {
        setAchievementsData(achievementsRes.value || null);
      } else {
        setAchievementsData(null);
      }

      if (failed.length > 0) {
        setLoadWarning(
          `Some overview data (${failed.join(", ")}) could not be loaded.`
        );
      }

      setLoading(false);
    }

    loadOverview();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  const studentName = getStudentDisplayName(user, profile);
  const profileForm = mapApiProfileToForm(profile, user);
  const completion = getProfileCompletion(profileForm);

  const overallRoadmap = calculateRoadmapProgress(roadmapTasks);
  const roadmapPreview = getRoadmapPreview(goals, roadmapTasks, 1);
  const nextTask = roadmapPreview.nextTasks[0] || null;

  const unlockedCount = achievementsData?.summary?.unlocked_count ?? null;
  const totalMilestones = achievementsData?.summary?.total_count ?? null;

  // Combine strictly validated upcoming goal & application deadlines
  const goalReminders = getUpcomingGoalDeadlines(goals, todayIso, 3).map(
    ({ goal, dateIso, daysLeft }) => ({
      id: `goal-${goal.id}`,
      title: goal.targetRole,
      subtitle: "Career goal target date",
      dateIso,
      daysLeft,
      to: "/learning-roadmap",
    })
  );
  const appReminders = getUpcomingApplicationDeadlines(applications, todayIso);
  const upcomingReminders = [...goalReminders, ...appReminders]
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .slice(0, 3);

  const recentActivity = loading
    ? []
    : buildRecentActivity({ applications, resumes, achievementsData });

  // Determine one focused "Next Step" from real student data
  let nextStep = null;
  if (!loading) {
    if (!profile || completion.percentage < 100) {
      nextStep = {
        eyebrow: "NEXT STEP",
        title: profile ? "Complete your student profile" : "Set up your student profile",
        description: profile
          ? `You've completed ${completion.completedFields} of ${completion.totalFields} profile fields. Finishing your profile improves opportunity matching and mock interviews.`
          : "Add your education, specialization, and target career role to unlock personalized career tools.",
        cta: profile ? "Finish Profile" : "Create Profile",
        to: "/profile",
      };
    } else if (skills.length === 0) {
      nextStep = {
        eyebrow: "NEXT STEP",
        title: "Add your core skills",
        description:
          "Build your skills inventory so Career Explorer can calculate accurate skill alignment for jobs and internships.",
        cta: "Add Skills",
        to: "/skills",
      };
    } else if (nextTask && roadmapPreview.goal) {
      nextStep = {
        eyebrow: "CONTINUE WHERE YOU LEFT OFF",
        title: nextTask.title,
        description: `Next task on your ${roadmapPreview.goal.targetRole} roadmap (${roadmapPreview.progress.completedTasks}/${roadmapPreview.progress.totalTasks} tasks completed).`,
        cta: "Open Learning Roadmap",
        to: "/learning-roadmap",
      };
    } else if (resumes.length === 0) {
      nextStep = {
        eyebrow: "NEXT STEP",
        title: "Build or analyze your resume",
        description:
          "Create an ATS-friendly resume or upload a PDF for structured feedback tailored to your target role.",
        cta: "Open Resume Builder",
        to: "/resume",
      };
    } else if (applications.length === 0) {
      nextStep = {
        eyebrow: "NEXT STEP",
        title: "Explore matching opportunities",
        description:
          "Browse live jobs and internships matched to your skills and save promising roles to your tracker.",
        cta: "Open Career Explorer",
        to: "/career-explorer",
      };
    } else {
      nextStep = {
        eyebrow: "RECOMMENDED PRACTICE",
        title: "Practice with a Mock Interview",
        description: profile?.target_role
          ? `Sharpen your responses for ${profile.target_role} with a dynamic, role-specific AI interview.`
          : "Sharpen your technical, behavioral, and HR interview responses with realistic practice sessions.",
        cta: "Start Mock Interview",
        to: "/mock-interviews",
      };
    }
  }

  const statItems = [
    {
      label: "Skills",
      value: loading ? "—" : String(skills.length),
      meta: skills.length === 1 ? "1 skill tracked" : `${skills.length} skills tracked`,
      icon: Sparkles,
      tone: "is-lavender",
      to: "/skills",
    },
    {
      label: "Roadmap Progress",
      value: loading ? "—" : `${overallRoadmap.percentage}%`,
      meta:
        overallRoadmap.totalTasks > 0
          ? `${overallRoadmap.completedTasks} of ${overallRoadmap.totalTasks} tasks`
          : `${goals.length} career ${goals.length === 1 ? "goal" : "goals"}`,
      icon: Target,
      tone: "is-blue",
      to: "/learning-roadmap",
    },
    {
      label: "Applications",
      value: loading ? "—" : String(applications.length),
      meta:
        applications.length > 0
          ? `${applications.filter((a) => a.status !== "Saved").length} submitted`
          : "None tracked yet",
      icon: Briefcase,
      tone: "is-emerald",
      to: "/applications",
    },
    {
      label: "Milestones",
      value: loading
        ? "—"
        : unlockedCount !== null && totalMilestones !== null
        ? `${unlockedCount}/${totalMilestones}`
        : "—",
      meta:
        achievementsData?.summary
          ? `${achievementsData.summary.completion_percent}% unlocked`
          : "View achievements",
      icon: Trophy,
      tone: "is-amber",
      to: "/achievements",
    },
  ];

  const hasSecondaryColumn = !loading && upcomingReminders.length > 0;

  return (
    <div className="min-dash">
      {/* 1. Personalized Welcome & Profile Completion */}
      <section className="min-dash-hero">
        <div className="min-dash-greeting">
          <div className="min-dash-hero-meta">
            <p className="eyebrow">CAREER OVERVIEW</p>
            {profile?.target_role && (
              <span className="min-dash-role-pill">{profile.target_role}</span>
            )}
          </div>
          <h1>
            {greeting}, {studentName}
          </h1>
          <p className="min-dash-subtitle">
            {profile?.target_role
              ? `Track your skills, roadmap milestones, and applications toward becoming a ${profile.target_role}.`
              : "Track your skills, roadmap milestones, and job readiness in one workspace."}
          </p>
        </div>

        <div className="min-dash-progress-card">
          <div className="min-dash-progress-head">
            <span>Profile completion</span>
            <strong>{loading ? "—" : `${completion.percentage}%`}</strong>
          </div>
          <div
            className="min-dash-progress-track"
            role="progressbar"
            aria-label="Profile completion"
            aria-valuenow={loading ? 0 : completion.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="min-dash-progress-fill"
              style={{ width: `${loading ? 0 : completion.percentage}%` }}
            />
          </div>
          <div className="min-dash-progress-foot">
            <span>
              {loading
                ? "Syncing your overview..."
                : `${completion.completedFields} of ${completion.totalFields} fields complete`}
            </span>
            {!loading &&
              (completion.percentage < 100 ? (
                <Link to="/profile" className="min-dash-progress-link">
                  Update
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>
              ) : (
                <span className="min-dash-complete-badge">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  Ready
                </span>
              ))}
          </div>
        </div>
      </section>

      {loadWarning && (
        <div className="min-dash-alert" role="alert">
          <div className="min-dash-alert-text">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{loadWarning}</span>
          </div>
          <button
            type="button"
            className="min-dash-retry-btn"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw size={13} />
            Retry
          </button>
        </div>
      )}

      {/* 2. Polished KPI Grid */}
      <section className="min-dash-stats" aria-label="Career statistics">
        {statItems.map((stat) => {
          const IconComponent = stat.icon;
          return (
            <Link key={stat.label} to={stat.to} className="min-dash-stat">
              <div className="min-dash-stat-top">
                <p>{stat.label}</p>
                <span className={`min-dash-stat-icon ${stat.tone}`} aria-hidden="true">
                  <IconComponent size={16} />
                </span>
              </div>
              <h2 className="min-dash-stat-value">{stat.value}</h2>
              <div className="min-dash-stat-foot">
                <span>{stat.meta}</span>
                <ArrowUpRight size={14} className="min-dash-stat-arrow" aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </section>

      {/* 3. Next Step & Upcoming Deadlines Row */}
      <section
        className={`min-dash-focus-grid ${!hasSecondaryColumn ? "is-single" : ""}`}
      >
        {/* Next Step */}
        <article className="min-dash-card min-dash-next-card">
          {loading ? (
            <div className="min-dash-skeleton-block" aria-label="Loading next step">
              <div className="min-dash-skeleton-line is-sm" />
              <div className="min-dash-skeleton-line is-lg" />
              <div className="min-dash-skeleton-line is-md" />
            </div>
          ) : nextStep ? (
            <>
              <div className="min-dash-card-head">
                <div className="min-dash-card-eyebrow">
                  <Compass size={14} aria-hidden="true" />
                  <span>{nextStep.eyebrow}</span>
                </div>
              </div>
              <h2>{nextStep.title}</h2>
              <p>{nextStep.description}</p>
              <div className="min-dash-next-actions">
                <Link to={nextStep.to} className="min-dash-primary-link">
                  {nextStep.cta}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : (
            <div className="min-dash-done-state">
              <CheckCircle2 size={20} aria-hidden="true" />
              <p>Use the sidebar to continue working on your career modules.</p>
            </div>
          )}
        </article>

        {/* Upcoming Deadlines — ONLY shown when valid upcoming reminders exist */}
        {hasSecondaryColumn && (
          <aside
            className="min-dash-card min-dash-reminders-card"
            aria-label="Upcoming deadlines"
          >
            <div className="min-dash-card-head">
              <div className="min-dash-card-eyebrow">
                <CalendarClock size={14} aria-hidden="true" />
                <span>UPCOMING DEADLINES</span>
              </div>
              <Link to="/notifications" className="min-dash-subtle-link">
                All reminders
              </Link>
            </div>

            <ul className="min-dash-reminder-list">
              {upcomingReminders.map((item) => {
                const urgencyClass =
                  item.daysLeft <= 3
                    ? "is-urgent"
                    : item.daysLeft <= 14
                    ? "is-soon"
                    : "is-normal";
                return (
                  <li key={item.id}>
                    <Link to={item.to} className="min-dash-reminder-item">
                      <div className={`min-dash-reminder-days ${urgencyClass}`}>
                        <strong>{item.daysLeft === 0 ? "Today" : item.daysLeft}</strong>
                        <span>
                          {item.daysLeft === 0
                            ? "due"
                            : item.daysLeft === 1
                            ? "day"
                            : "days"}
                        </span>
                      </div>
                      <div className="min-dash-reminder-info">
                        <strong>{item.title}</strong>
                        <span>
                          {item.subtitle} · {formatDisplayDate(item.dateIso)}
                        </span>
                      </div>
                      <ArrowUpRight
                        size={14}
                        className="min-dash-row-arrow"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </section>

      {/* 4. Recent Activity — rendered ONLY when real timestamped activity exists */}
      {recentActivity.length > 0 && (
        <section className="min-dash-card min-dash-activity-card" aria-label="Recent activity">
          <div className="min-dash-card-head">
            <div className="min-dash-card-eyebrow">
              <Activity size={14} aria-hidden="true" />
              <span>RECENT ACTIVITY</span>
            </div>
            <Link to="/applications" className="min-dash-subtle-link">
              View tracker
            </Link>
          </div>

          <ul className="min-dash-activity-grid">
            {recentActivity.map((item) => {
              const IconComponent = item.icon;
              return (
                <li key={item.id}>
                  <Link to={item.to} className="min-dash-activity-item">
                    <span
                      className={`min-dash-activity-icon ${item.tone}`}
                      aria-hidden="true"
                    >
                      <IconComponent size={15} />
                    </span>
                    <div className="min-dash-activity-body">
                      <strong>{item.title}</strong>
                      <span>{item.meta}</span>
                    </div>
                    <time className="min-dash-activity-time" dateTime={item.timestamp}>
                      {formatRelativeTimestamp(item.timestamp)}
                    </time>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export default Dashboard;
