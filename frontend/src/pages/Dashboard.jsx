import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  DashboardEmptyState,
  DashboardPanel,
} from "../components/dashboard/DashboardPanel";
import NavIcon from "../components/layout/NavIcon";
import { useAuth } from "../context/AuthContext";
import {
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
  getActiveGoalProgress,
  getRoadmapPreview,
  getTodayIsoDate,
  getUpcomingGoalDeadlines,
} from "../utils/dashboardInsights";
import {
  getProfileCompletion,
  mapApiProfileToForm,
} from "../utils/profileStorage";

function getDisplayName(user, profile) {
  const fromProfile = profile?.full_name?.trim();
  const fromMetadata =
    user?.user_metadata?.full_name?.trim() || user?.user_metadata?.name?.trim();
  const fromEmail = user?.email ? user.email.split("@")[0] : "";
  const name = fromProfile || fromMetadata || fromEmail || "Student";
  return name.split(" ")[0];
}

function Dashboard() {
  const auth = useAuth();
  const user = auth?.user ?? null;
  const accessToken = auth?.session?.access_token ?? null;
  const userId = user?.id ?? null;

  const [todayIso] = useState(() => getTodayIsoDate());
  const [reloadNonce, setReloadNonce] = useState(0);

  const [profile, setProfile] = useState(null);
  const [skills, setSkills] = useState([]);
  const [goals, setGoals] = useState([]);
  const [roadmapTasks, setRoadmapTasks] = useState([]);
  const [applications, setApplications] = useState([]);
  const [resumes, setResumes] = useState([]);

  const [loading, setLoading] = useState(() => Boolean(accessToken));
  const [profileError, setProfileError] = useState(null);
  const [loadWarning, setLoadWarning] = useState(null);

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function loadDashboardData() {
      setLoading(true);
      setProfileError(null);
      setLoadWarning(null);

      const results = await Promise.allSettled([
        getMyProfile(accessToken, { signal: controller.signal }),
        getMySkills(accessToken, { signal: controller.signal }),
        getMyGoals(accessToken, { signal: controller.signal }),
        getMyRoadmapTasks(accessToken, { signal: controller.signal }),
        getMyApplications({ accessToken, signal: controller.signal }),
        getMyResumes(accessToken, { signal: controller.signal }),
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
      ] = results;

      const failedSections = [];

      if (profileRes.status === "fulfilled") {
        setProfile(profileRes.value);
      } else {
        setProfile(null);
        setProfileError(
          profileRes.reason?.message || "Unable to load your profile."
        );
        failedSections.push("profile");
      }

      if (skillsRes.status === "fulfilled") {
        setSkills(Array.isArray(skillsRes.value) ? skillsRes.value : []);
      } else {
        setSkills([]);
        failedSections.push("skills");
      }

      if (goalsRes.status === "fulfilled") {
        const rawGoals = Array.isArray(goalsRes.value) ? goalsRes.value : [];
        setGoals(rawGoals.map(mapApiGoalToUi));
      } else {
        setGoals([]);
        failedSections.push("career goals");
      }

      if (tasksRes.status === "fulfilled") {
        const rawTasks = Array.isArray(tasksRes.value) ? tasksRes.value : [];
        setRoadmapTasks(rawTasks.map(mapApiTaskToUi));
      } else {
        setRoadmapTasks([]);
        failedSections.push("roadmap tasks");
      }

      if (appsRes.status === "fulfilled") {
        setApplications(Array.isArray(appsRes.value) ? appsRes.value : []);
      } else {
        setApplications([]);
        failedSections.push("applications");
      }

      if (resumesRes.status === "fulfilled") {
        setResumes(Array.isArray(resumesRes.value) ? resumesRes.value : []);
      } else {
        setResumes([]);
      }

      if (failedSections.length > 0) {
        setLoadWarning(
          `Some dashboard data (${failedSections.join(", ")}) could not be loaded. Check that the backend is running.`
        );
      }

      setLoading(false);
    }

    loadDashboardData();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, reloadNonce]);

  const displayName = getDisplayName(user, profile);
  const completion = getProfileCompletion(
    profile ? mapApiProfileToForm(profile, userId) : {}
  );

  const activeGoals = goals.filter((goal) => goal.status !== "Completed");
  const overallProgress = calculateRoadmapProgress(roadmapTasks);
  const completedTasks = overallProgress.completedTasks;
  const goalProgressList = getActiveGoalProgress(goals, roadmapTasks).slice(0, 3);
  const roadmapPreview = getRoadmapPreview(goals, roadmapTasks);
  const upcomingDeadlines = getUpcomingGoalDeadlines(goals, todayIso);

  const savedApplicationsCount = applications.filter(
    (app) => app.status === "Saved"
  ).length;
  const appliedApplicationsCount = applications.filter(
    (app) => app.status !== "Saved"
  ).length;
  const recentApplications = applications.slice(0, 4);

  const overviewCards = [
    {
      label: "Total Skills",
      value: loading ? "…" : String(skills.length),
      note:
        skills.length > 0
          ? "Synced with My Skills"
          : "No skills added yet",
      icon: "skills",
      to: "/skills",
    },
    {
      label: "Active Career Goals",
      value: loading ? "…" : String(activeGoals.length),
      note:
        overallProgress.totalTasks > 0
          ? `${completedTasks}/${overallProgress.totalTasks} tasks · ${overallProgress.percentage}% progress`
          : goals.length > 0
          ? `${goals.length} total goal${goals.length === 1 ? "" : "s"}`
          : "No goals defined yet",
      icon: "goal",
      to: "/learning-roadmap",
    },
    {
      label: "Resume Status",
      value: loading
        ? "…"
        : resumes.length > 0
        ? `${resumes.length} Saved`
        : "Not created",
      note:
        resumes.length > 0
          ? resumes[0]?.title || "Saved in Resume Builder"
          : "Create a resume in Resume Builder",
      icon: "resume",
      to: "/resume",
    },
    {
      label: "Applications",
      value: loading ? "…" : String(applications.length),
      note:
        applications.length > 0
          ? `${savedApplicationsCount} saved · ${appliedApplicationsCount} active`
          : "No applications tracked yet",
      icon: "applications",
      to: "/applications",
    },
  ];

  return (
    <div className="student-dashboard">
      {/* 1 & 2. Welcome + profile completion */}
      <section className="dash-hero">
        <div className="dash-hero-text">
          <p className="eyebrow">STUDENT DASHBOARD</p>
          <h1>Welcome back, {displayName}!</h1>
          <p>
            {profile?.target_role
              ? `You're working towards becoming a ${profile.target_role}. Here's where you stand today.`
              : "Track your profile, skills, learning roadmap, resume, and applications in one place."}
          </p>
        </div>

        <div className="dash-hero-progress">
          <div className="dash-hero-progress-top">
            <span>Profile completion</span>
            <strong>{loading ? "…" : `${completion.percentage}%`}</strong>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Profile completion"
            aria-valuenow={loading ? 0 : completion.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="progress-fill"
              style={{ width: `${loading ? 0 : completion.percentage}%` }}
            />
          </div>
          <small>
            {loading
              ? "Loading your dashboard..."
              : profileError
              ? "Profile could not be loaded. Check that the backend is running."
              : profile
              ? `${completion.completedFields} of ${completion.totalFields} fields completed`
              : "You haven't created your profile yet."}
          </small>
          {!loading && completion.percentage < 100 && (
            <Link to="/profile" className="dash-hero-cta">
              {profile ? "Complete your profile" : "Create your profile"}
              <NavIcon name="arrow" size={14} />
            </Link>
          )}
        </div>
      </section>

      {loadWarning && (
        <div className="status-banner status-error" role="alert">
          <span>{loadWarning}</span>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {/* 3. Overview cards */}
      <section className="dash-stats" aria-label="Overview">
        {overviewCards.map((card) => (
          <Link key={card.label} to={card.to} className="dash-stat-card">
            <span className="dash-stat-icon">
              <NavIcon name={card.icon} size={18} />
            </span>
            <div>
              <p>{card.label}</p>
              <h3>{card.value}</h3>
              <small>{card.note}</small>
            </div>
          </Link>
        ))}
      </section>

      <div className="dash-grid">
        <div className="dash-col-main">
          {/* 4. Career progress */}
          <DashboardPanel
            title="Career Progress"
            subtitle={
              overallProgress.totalTasks > 0
                ? `Overall roadmap progress: ${completedTasks}/${overallProgress.totalTasks} tasks completed (${overallProgress.percentage}%)`
                : "Roadmap completion for your active career goals"
            }
            icon="trend"
            actionLabel="View roadmap"
            actionTo="/learning-roadmap"
          >
            {loading ? (
              <p className="dash-footnote">Loading career progress...</p>
            ) : goalProgressList.length === 0 ? (
              <DashboardEmptyState
                title="No active career goals"
                description="Set a career goal and break it into roadmap tasks to start tracking progress."
                actionLabel="Add a career goal"
                actionTo="/learning-roadmap"
              />
            ) : (
              <ul className="dash-progress-list">
                {goalProgressList.map(({ goal, progress }) => (
                  <li key={goal.id}>
                    <div className="dash-progress-row">
                      <div>
                        <strong>{goal.targetRole}</strong>
                        <span>
                          {progress.completedTasks}/{progress.totalTasks} tasks ·{" "}
                          {goal.status}
                        </span>
                      </div>
                      <span className="dash-progress-value">
                        {progress.percentage}%
                      </span>
                    </div>
                    <div className="progress-track progress-track-sm">
                      <div
                        className="progress-fill"
                        style={{ width: `${progress.percentage}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </DashboardPanel>

          {/* 6. Learning roadmap preview */}
          <DashboardPanel
            title="Learning Roadmap"
            subtitle={
              roadmapPreview.goal
                ? `${roadmapPreview.goal.targetRole} · ${roadmapPreview.progress.percentage}% complete (${roadmapPreview.progress.completedTasks}/${roadmapPreview.progress.totalTasks} tasks)`
                : "Your upcoming learning tasks"
            }
            icon="roadmap"
            actionLabel="Open roadmap"
            actionTo="/learning-roadmap"
          >
            {loading ? (
              <p className="dash-footnote">Loading roadmap tasks...</p>
            ) : !roadmapPreview.goal ? (
              <DashboardEmptyState
                title="No roadmap yet"
                description="Create a career goal to build a step-by-step learning roadmap."
                actionLabel="Build your roadmap"
                actionTo="/learning-roadmap"
              />
            ) : roadmapPreview.nextTasks.length === 0 ? (
              <DashboardEmptyState
                title={
                  roadmapPreview.progress.totalTasks === 0
                    ? "No tasks added yet"
                    : "All tasks completed"
                }
                description={
                  roadmapPreview.progress.totalTasks === 0
                    ? "Add roadmap tasks to this goal to see your next steps here."
                    : "Great work! Add new tasks to keep building momentum."
                }
                actionLabel="Manage tasks"
                actionTo="/learning-roadmap"
              />
            ) : (
              <ol className="dash-roadmap-list">
                {roadmapPreview.nextTasks.map((task) => (
                  <li key={task.id}>
                    <span
                      className={`dash-roadmap-dot ${
                        task.status === "In Progress" ? "in-progress" : ""
                      }`.trim()}
                      aria-hidden="true"
                    />
                    <div>
                      <strong>{task.title}</strong>
                      <span>
                        {task.category} · Est. {task.estimatedDuration}
                      </span>
                    </div>
                    <span className="dash-roadmap-status">{task.status}</span>
                  </li>
                ))}
              </ol>
            )}
          </DashboardPanel>

          {/* 5. Career Explorer quick access */}
          <DashboardPanel
            title="Explore Career Opportunities"
            subtitle="Discover live jobs and internships with skill alignment"
            icon="explorer"
            actionLabel="Open Career Explorer"
            actionTo="/career-explorer"
          >
            <DashboardEmptyState
              title="Browse live opportunities"
              description={
                profile?.target_role
                  ? `Explore Youth4work listings aligned with your target role (${profile.target_role}) and saved skills.`
                  : "Explore Youth4work jobs and internships with deterministic skill alignment based on your profile and skills."
              }
              actionLabel="Go to Career Explorer"
              actionTo="/career-explorer"
            />
          </DashboardPanel>
        </div>

        <div className="dash-col-side">
          {/* 8. Upcoming reminders */}
          <DashboardPanel
            title="Upcoming Reminders"
            subtitle="Goal deadlines from your roadmap"
            icon="calendar"
          >
            {loading ? (
              <p className="dash-footnote">Loading reminders...</p>
            ) : upcomingDeadlines.length === 0 ? (
              <DashboardEmptyState
                title="Nothing scheduled"
                description="Goal target dates will appear here once you add career goals."
              />
            ) : (
              <ul className="dash-reminder-list">
                {upcomingDeadlines.map(({ goal, daysLeft }) => (
                  <li key={goal.id}>
                    <div className="dash-reminder-date">
                      <strong>{daysLeft}</strong>
                      <span>{daysLeft === 1 ? "day" : "days"}</span>
                    </div>
                    <div>
                      <strong>{goal.targetRole}</strong>
                      <span>Goal deadline · {formatDisplayDate(goal.targetDate)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </DashboardPanel>

          {/* 7. Recent application activity */}
          <DashboardPanel
            title="Recent Applications"
            subtitle="Your latest saved and active applications"
            icon="applications"
            actionLabel="View tracker"
            actionTo="/applications"
          >
            {loading ? (
              <p className="dash-footnote">Loading applications...</p>
            ) : recentApplications.length === 0 ? (
              <DashboardEmptyState
                title="No application activity yet"
                description="Save opportunities from Career Explorer or add an application manually to track them here."
                actionLabel="Open Application Tracker"
                actionTo="/applications"
              />
            ) : (
              <ol className="dash-roadmap-list">
                {recentApplications.map((app) => (
                  <li key={app.id}>
                    <span
                      className={`dash-roadmap-dot ${
                        app.status === "Interview" || app.status === "Applied"
                          ? "in-progress"
                          : ""
                      }`.trim()}
                      aria-hidden="true"
                    />
                    <div>
                      <strong>{app.title}</strong>
                      <span>
                        {[app.company, app.location].filter(Boolean).join(" · ") ||
                          app.source}
                      </span>
                    </div>
                    <span className="dash-roadmap-status">{app.status}</span>
                  </li>
                ))}
              </ol>
            )}
          </DashboardPanel>

          {/* 9. Achievements preview */}
          <DashboardPanel
            title="Achievements"
            subtitle="Milestones you've reached"
            icon="achievements"
          >
            <DashboardEmptyState
              badge="Coming soon"
              title="Achievements are not available yet"
              description={
                completedTasks > 0
                  ? `You've completed ${completedTasks} roadmap ${
                      completedTasks === 1 ? "task" : "tasks"
                    }. Milestone badges will appear here when Achievements launches.`
                  : "Complete roadmap tasks now — milestone badges will appear here when Achievements launches."
              }
            />
          </DashboardPanel>
        </div>
      </div>

      <p className="dash-footnote">
        Dashboard metrics are synced with your CareerMind account via FastAPI
        and Supabase.
      </p>
    </div>
  );
}

export default Dashboard;
