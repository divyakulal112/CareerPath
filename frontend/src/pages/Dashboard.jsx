import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileText,
  Mic,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from "lucide-react";
import {
  AnimatedCounter,
  InteractiveBarChart,
  ProgressRing,
  RevealSection,
  SpotlightCard,
} from "../components/ui";
import CapabilitiesSection from "../components/dashboard/CapabilitiesSection";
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
        tone: "is-amber",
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

  return items.sort((a, b) => b.ms - a.ms).slice(0, 5);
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
  const [loadedFlags, setLoadedFlags] = useState({
    profile: false,
    roadmap: false,
    achievements: false,
  });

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

      setLoadedFlags({
        profile: profileRes.status === "fulfilled",
        roadmap: tasksRes.status === "fulfilled",
        achievements: achievementsRes.status === "fulfilled",
      });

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

  const unlockedCount = achievementsData?.summary?.unlocked_count ?? 0;
  const totalMilestones = achievementsData?.summary?.total_count ?? 0;
  const milestonePercent = achievementsData?.summary?.completion_percent ?? 0;

  // Composite Career Readiness from real loaded student metrics only (returns null if unavailable)
  const readinessScore = useMemo(() => {
    if (loading) return null;
    const signals = [];
    if (loadedFlags.profile && profile) {
      signals.push(completion.percentage);
    }
    if (loadedFlags.roadmap && overallRoadmap.totalTasks > 0) {
      signals.push(overallRoadmap.percentage);
    }
    if (loadedFlags.achievements && totalMilestones > 0) {
      signals.push(milestonePercent);
    }
    if (signals.length === 0) return null;
    return Math.round(
      signals.reduce((sum, val) => sum + val, 0) / signals.length
    );
  }, [
    loading,
    loadedFlags.profile,
    loadedFlags.roadmap,
    loadedFlags.achievements,
    profile,
    completion.percentage,
    overallRoadmap.totalTasks,
    overallRoadmap.percentage,
    totalMilestones,
    milestonePercent,
  ]);

  // Real data visualization: Application Pipeline or Skill Proficiency breakdown
  const analyticsChart = useMemo(() => {
    if (applications.length > 0) {
      const stages = [
        { key: "Saved", label: "Saved", tone: "neutral" },
        { key: "Applied", label: "Applied", tone: "blue" },
        { key: "Interview", label: "Interview", tone: "amber" },
        { key: "Offer", label: "Offer", tone: "emerald" },
        { key: "Rejected", label: "Rejected", tone: "rose" },
      ];
      const data = stages
        .map((stage) => {
          const count = applications.filter(
            (app) => (app.status || "Saved") === stage.key
          ).length;
          return {
            label: stage.label,
            value: count,
            tone: stage.tone,
            hint: `${count} ${count === 1 ? "application" : "applications"} in ${stage.label}`,
          };
        })
        .filter((d) => d.value > 0);

      return {
        eyebrow: "APPLICATION PIPELINE",
        linkLabel: "Open tracker",
        linkTo: "/applications",
        data,
        emptyText: "Track job applications to visualize your funnel.",
      };
    }

    if (skills.length > 0) {
      const levels = [
        { key: "advanced", label: "Advanced", tone: "amber" },
        { key: "intermediate", label: "Intermediate", tone: "blue" },
        { key: "beginner", label: "Beginner", tone: "emerald" },
      ];
      const data = levels
        .map((lvl) => {
          const count = skills.filter(
            (s) => String(s.proficiency || "").toLowerCase() === lvl.key
          ).length;
          return {
            label: lvl.label,
            value: count,
            tone: lvl.tone,
            hint: `${count} ${lvl.label.toLowerCase()} ${count === 1 ? "skill" : "skills"}`,
          };
        })
        .filter((d) => d.value > 0);

      return {
        eyebrow: "SKILL DISTRIBUTION",
        linkLabel: "Manage skills",
        linkTo: "/skills",
        data,
        emptyText: "Add skills with proficiency levels to see your breakdown.",
      };
    }

    return {
      eyebrow: "CAREER ANALYTICS",
      linkLabel: "Explore roles",
      linkTo: "/career-explorer",
      data: [],
      emptyText:
        "Add skills or track applications to unlock live pipeline analytics.",
    };
  }, [applications, skills]);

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
    .slice(0, 4);

  const recentActivity = loading
    ? []
    : buildRecentActivity({ applications, resumes, achievementsData });

  // Determine one focused "Next Step" from real student data
  let nextStep = null;
  if (!loading) {
    if (!profile || completion.percentage < 100) {
      nextStep = {
        eyebrow: "NEXT PRIORITY",
        title: profile
          ? "Complete your student profile"
          : "Set up your student profile",
        description: profile
          ? `You have completed ${completion.completedFields} of ${completion.totalFields} profile fields. Finishing your profile sharpens opportunity matching and mock interviews.`
          : "Add your education, specialization, and target career role to unlock personalized career tools.",
        cta: profile ? "Finish Profile" : "Create Profile",
        to: "/profile",
      };
    } else if (skills.length === 0) {
      nextStep = {
        eyebrow: "NEXT PRIORITY",
        title: "Add your core skills",
        description:
          "Build your skills inventory so Career Explorer can calculate accurate skill alignment for jobs and internships.",
        cta: "Add Skills",
        to: "/skills",
      };
    } else if (nextTask && roadmapPreview.goal) {
      nextStep = {
        eyebrow: "CONTINUE ROADMAP",
        title: nextTask.title,
        description: `Next task on your ${roadmapPreview.goal.targetRole} roadmap (${roadmapPreview.progress.completedTasks}/${roadmapPreview.progress.totalTasks} tasks completed).`,
        cta: "Open Learning Roadmap",
        to: "/learning-roadmap",
      };
    } else if (resumes.length === 0) {
      nextStep = {
        eyebrow: "NEXT PRIORITY",
        title: "Build or analyze your resume",
        description:
          "Create an ATS-friendly resume or upload a PDF for structured feedback tailored to your target role.",
        cta: "Open Resume Builder",
        to: "/resume",
      };
    } else if (applications.length === 0) {
      nextStep = {
        eyebrow: "NEXT PRIORITY",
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

  const submittedApps = applications.filter((a) => a.status !== "Saved").length;

  const kpiCards = [
    {
      label: "Skills Tracked",
      numericValue: skills.length,
      suffix: "",
      meta:
        skills.length === 1
          ? "1 verified skill"
          : `${skills.length} skills in profile`,
      icon: Sparkles,
      tone: "is-amber",
      to: "/skills",
    },
    {
      label: "Roadmap Progress",
      numericValue: overallRoadmap.percentage,
      suffix: "%",
      meta:
        overallRoadmap.totalTasks > 0
          ? `${overallRoadmap.completedTasks} of ${overallRoadmap.totalTasks} tasks done`
          : `${goals.length} career ${goals.length === 1 ? "goal" : "goals"}`,
      icon: Target,
      tone: "is-blue",
      to: "/learning-roadmap",
    },
    {
      label: "Applications",
      numericValue: applications.length,
      suffix: "",
      meta:
        applications.length > 0
          ? `${submittedApps} submitted`
          : "None tracked yet",
      icon: Briefcase,
      tone: "is-emerald",
      to: "/applications",
    },
    {
      label: "Milestones",
      numericValue: unlockedCount,
      suffix: totalMilestones > 0 ? `/${totalMilestones}` : "",
      meta:
        totalMilestones > 0
          ? `${milestonePercent}% unlocked`
          : "View achievements",
      icon: Trophy,
      tone: "is-amber",
      to: "/achievements",
    },
  ];

  const hasDeadlines = !loading && upcomingReminders.length > 0;
  const hasActivity = !loading && recentActivity.length > 0;

  return (
    <div className="bento-dash">
      {/* Row 1: Asymmetrical Bento Hero + Career Readiness Ring */}
      <section className="bento-hero-grid" aria-label="Career overview">
        <SpotlightCard className="bento-hero-card">
          <div className="bento-hero-meta">
            <span className="bento-eyebrow">CAREER WORKSPACE // OVERVIEW</span>
            {profile?.target_role && (
              <span className="bento-role-pill">{profile.target_role}</span>
            )}
          </div>
          <h1>
            {greeting}, {studentName}
          </h1>
          <p className="bento-hero-subtitle">
            {profile?.target_role
              ? `Track your skills, roadmap milestones, and applications toward becoming a ${profile.target_role}.`
              : "Track your skills, roadmap milestones, and job readiness in one workspace."}
          </p>

          <div className="bento-quick-actions" aria-label="Quick actions">
            <Link to="/resume" className="bento-quick-pill">
              <FileText size={13} aria-hidden="true" />
              Resume Analyzer
            </Link>
            <Link to="/mock-interviews" className="bento-quick-pill">
              <Mic size={13} aria-hidden="true" />
              Mock Interview
            </Link>
            <Link to="/career-explorer" className="bento-quick-pill">
              <Compass size={13} aria-hidden="true" />
              Career Explorer
            </Link>
            <Link to="/learning-roadmap" className="bento-quick-pill">
              <Target size={13} aria-hidden="true" />
              Learning Roadmap
            </Link>
          </div>
        </SpotlightCard>

        <SpotlightCard className="bento-readiness-card">
          <div className="bento-readiness-ring-col">
            <ProgressRing
              value={readinessScore ?? 0}
              valueText={readinessScore === null ? "—" : null}
              loading={loading}
              size={112}
              strokeWidth={8}
              tone="amber"
              label={readinessScore === null && !loading ? "N/A" : "READY"}
              ariaLabel={
                readinessScore === null
                  ? "Career readiness unavailable"
                  : `Overall career readiness ${readinessScore} percent`
              }
            />
          </div>
          <div className="bento-readiness-info">
            <span className="bento-eyebrow">READINESS INDEX</span>
            {readinessScore === null && !loading ? (
              <p className="bento-readiness-unavailable">
                Not enough data yet. Save your profile or add roadmap tasks to
                calculate readiness.
              </p>
            ) : (
              <ul className="bento-readiness-list">
                <li>
                  <span>Profile</span>
                  <strong>
                    {loading || !loadedFlags.profile
                      ? "—"
                      : `${completion.percentage}%`}
                  </strong>
                </li>
                <li>
                  <span>Roadmap</span>
                  <strong>
                    {loading || !loadedFlags.roadmap
                      ? "—"
                      : `${overallRoadmap.percentage}%`}
                  </strong>
                </li>
                <li>
                  <span>Milestones</span>
                  <strong>
                    {loading || !loadedFlags.achievements
                      ? "—"
                      : `${milestonePercent}%`}
                  </strong>
                </li>
              </ul>
            )}
            {!loading &&
              (completion.percentage < 100 ? (
                <Link to="/profile" className="bento-readiness-link">
                  Complete profile ({completion.completedFields}/
                  {completion.totalFields})
                  <ArrowRight size={12} aria-hidden="true" />
                </Link>
              ) : (
                <span className="bento-complete-badge">
                  <CheckCircle2 size={12} aria-hidden="true" />
                  Profile complete
                </span>
              ))}
          </div>
        </SpotlightCard>
      </section>

      {loadWarning && (
        <div className="bento-alert" role="alert">
          <div className="bento-alert-text">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{loadWarning}</span>
          </div>
          <button
            type="button"
            className="bento-retry-btn"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            <RefreshCw size={13} aria-hidden="true" />
            Retry
          </button>
        </div>
      )}

      {/* Row 2: Staggered KPI Bento Strip */}
      <section className="bento-kpi-grid" aria-label="Career statistics">
        {kpiCards.map((stat, idx) => {
          const IconComponent = stat.icon;
          return (
            <Link
              key={stat.label}
              to={stat.to}
              className="bento-kpi-link cm-stagger"
              style={{ "--stagger-index": idx }}
            >
              <SpotlightCard interactive className="bento-kpi-card">
                <div className="bento-kpi-top">
                  <p>{stat.label}</p>
                  <span
                    className={`bento-kpi-icon ${stat.tone}`}
                    aria-hidden="true"
                  >
                    <IconComponent size={16} />
                  </span>
                </div>
                <div className="bento-kpi-value">
                  {loading ? (
                    "—"
                  ) : (
                    <AnimatedCounter
                      value={stat.numericValue}
                      suffix={stat.suffix}
                    />
                  )}
                </div>
                <div className="bento-kpi-foot">
                  <span>{stat.meta}</span>
                  <ArrowUpRight
                    size={14}
                    className="bento-kpi-arrow"
                    aria-hidden="true"
                  />
                </div>
              </SpotlightCard>
            </Link>
          );
        })}
      </section>

      {/* Row 3: Asymmetrical Focus (Next Step) + Live Analytics Chart */}
      <section className="bento-focus-grid" aria-label="Next step and analytics">
        <SpotlightCard className="bento-panel bento-next-panel">
          {loading ? (
            <div className="bento-skeleton" aria-label="Loading next step">
              <div className="bento-skeleton-line is-sm" />
              <div className="bento-skeleton-line is-lg" />
              <div className="bento-skeleton-line is-md" />
            </div>
          ) : nextStep ? (
            <>
              <div className="bento-panel-head">
                <span className="bento-panel-eyebrow">
                  <Compass size={14} aria-hidden="true" />
                  {nextStep.eyebrow}
                </span>
              </div>
              <h2 className="bento-next-title">{nextStep.title}</h2>
              <p className="bento-next-desc">{nextStep.description}</p>
              <div className="bento-next-actions">
                <Link to={nextStep.to} className="bento-primary-cta">
                  {nextStep.cta}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>
            </>
          ) : (
            <div className="bento-done-state">
              <CheckCircle2 size={20} aria-hidden="true" />
              <p>Use the sidebar or press ⌘K to jump to any module.</p>
            </div>
          )}
        </SpotlightCard>

        <SpotlightCard className="bento-panel bento-chart-panel">
          <div className="bento-panel-head">
            <span className="bento-panel-eyebrow">
              <BarChart3 size={14} aria-hidden="true" />
              {analyticsChart.eyebrow}
            </span>
            <Link to={analyticsChart.linkTo} className="bento-subtle-link">
              {analyticsChart.linkLabel}
            </Link>
          </div>
          {loading ? (
            <div className="bento-skeleton" aria-label="Loading chart">
              <div className="bento-skeleton-line is-lg" />
              <div className="bento-skeleton-line is-md" />
              <div className="bento-skeleton-line is-sm" />
            </div>
          ) : (
            <InteractiveBarChart
              data={analyticsChart.data}
              orientation="horizontal"
              emptyText={analyticsChart.emptyText}
            />
          )}
        </SpotlightCard>
      </section>

      {/* Row 4: Upcoming Deadlines & Recent Activity Timeline */}
      {(hasDeadlines || hasActivity) && (
        <RevealSection
          className={`bento-bottom-grid ${
            hasDeadlines && hasActivity ? "" : "is-single"
          }`.trim()}
        >
          {hasDeadlines && (
            <SpotlightCard
              as="aside"
              className="bento-panel"
              aria-label="Upcoming deadlines"
            >
              <div className="bento-panel-head">
                <span className="bento-panel-eyebrow">
                  <CalendarClock size={14} aria-hidden="true" />
                  UPCOMING DEADLINES
                </span>
                <Link to="/notifications" className="bento-subtle-link">
                  All reminders
                </Link>
              </div>

              <ul className="bento-reminder-list">
                {upcomingReminders.map((item) => {
                  const urgencyClass =
                    item.daysLeft <= 3
                      ? "is-urgent"
                      : item.daysLeft <= 14
                        ? "is-soon"
                        : "is-normal";
                  return (
                    <li key={item.id}>
                      <Link to={item.to} className="bento-reminder-item">
                        <div className={`bento-reminder-days ${urgencyClass}`}>
                          <strong>
                            {item.daysLeft === 0 ? "Today" : item.daysLeft}
                          </strong>
                          <span>
                            {item.daysLeft === 0
                              ? "due"
                              : item.daysLeft === 1
                                ? "day"
                                : "days"}
                          </span>
                        </div>
                        <div className="bento-reminder-info">
                          <strong>{item.title}</strong>
                          <span>
                            {item.subtitle} · {formatDisplayDate(item.dateIso)}
                          </span>
                        </div>
                        <ArrowUpRight
                          size={14}
                          className="bento-row-arrow"
                          aria-hidden="true"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </SpotlightCard>
          )}

          {hasActivity && (
            <SpotlightCard
              as="section"
              className="bento-panel"
              aria-label="Recent activity"
            >
              <div className="bento-panel-head">
                <span className="bento-panel-eyebrow">
                  <Activity size={14} aria-hidden="true" />
                  RECENT ACTIVITY
                </span>
                <Link to="/applications" className="bento-subtle-link">
                  View tracker
                </Link>
              </div>

              <ol className="bento-timeline">
                {recentActivity.map((item) => {
                  const IconComponent = item.icon;
                  return (
                    <li key={item.id} className="bento-timeline-node">
                      <Link to={item.to} className="bento-timeline-item">
                        <span
                          className={`bento-timeline-icon ${item.tone}`}
                          aria-hidden="true"
                        >
                          <IconComponent size={14} />
                        </span>
                        <div className="bento-timeline-body">
                          <strong>{item.title}</strong>
                          <span>{item.meta}</span>
                        </div>
                        <time
                          className="bento-timeline-time"
                          dateTime={item.timestamp}
                        >
                          {formatRelativeTimestamp(item.timestamp)}
                        </time>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </SpotlightCard>
          )}
        </RevealSection>
      )}

      {/* Row 5: Capabilities Showcase */}
      <RevealSection delay={60}>
        <CapabilitiesSection />
      </RevealSection>
    </div>
  );
}

export default Dashboard;
