import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  DashboardEmptyState,
  DashboardPanel,
} from "../components/dashboard/DashboardPanel";
import NavIcon from "../components/layout/NavIcon";
import { useAuth } from "../context/AuthContext";
import { getMyProfile } from "../services/api";
import {
  calculateRoadmapProgress,
  loadGoalsFromStorage,
  loadRoadmapTasksFromStorage,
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
import { loadSkillsFromStorage } from "../utils/skillsStorage";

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

  // Locally stored modules (Skills, Goals & Roadmap) are read once on mount.
  const [skills] = useState(() => loadSkillsFromStorage());
  const [goals] = useState(() => loadGoalsFromStorage());
  const [roadmapTasks] = useState(() => loadRoadmapTasksFromStorage());
  const [todayIso] = useState(() => getTodayIsoDate());

  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(() => Boolean(accessToken));
  const [profileError, setProfileError] = useState(null);

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    const controller = new AbortController();

    getMyProfile(accessToken, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile(data);
          setProfileError(null);
          setProfileLoading(false);
        }
      })
      .catch((err) => {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setProfileError(err?.message || "Unable to load your profile.");
        setProfileLoading(false);
      });

    return () => controller.abort();
  }, [accessToken]);

  const displayName = getDisplayName(user, profile);
  const completion = getProfileCompletion(
    profile ? mapApiProfileToForm(profile, userId) : {}
  );

  const activeGoals = goals.filter((goal) => goal.status !== "Completed");
  const completedTasks = calculateRoadmapProgress(roadmapTasks).completedTasks;
  const goalProgressList = getActiveGoalProgress(goals, roadmapTasks).slice(0, 3);
  const roadmapPreview = getRoadmapPreview(goals, roadmapTasks);
  const upcomingDeadlines = getUpcomingGoalDeadlines(goals, todayIso);

  const overviewCards = [
    {
      label: "Total Skills",
      value: String(skills.length),
      note: skills.length > 0 ? "Saved in My Skills" : "No skills added yet",
      icon: "skills",
      to: "/skills",
    },
    {
      label: "Career Goals",
      value: String(goals.length),
      note:
        goals.length > 0
          ? `${activeGoals.length} active`
          : "No goals defined yet",
      icon: "goal",
      to: "/learning-roadmap",
    },
    {
      label: "Resume Status",
      value: "Not started",
      note: "Resume builder coming soon",
      icon: "resume",
      to: "/resume",
      muted: true,
    },
    {
      label: "Applications",
      value: "—",
      note: "Tracker coming soon",
      icon: "applications",
      to: "/applications",
      muted: true,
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
              : "Track your profile, skills, and learning roadmap in one place."}
          </p>
        </div>

        <div className="dash-hero-progress">
          <div className="dash-hero-progress-top">
            <span>Profile completion</span>
            <strong>{profileLoading ? "…" : `${completion.percentage}%`}</strong>
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Profile completion"
            aria-valuenow={completion.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="progress-fill"
              style={{ width: `${profileLoading ? 0 : completion.percentage}%` }}
            />
          </div>
          <small>
            {profileLoading
              ? "Loading your profile..."
              : profileError
              ? "Profile could not be loaded. Check that the backend is running."
              : profile
              ? `${completion.completedFields} of ${completion.totalFields} fields completed`
              : "You haven't created your profile yet."}
          </small>
          {!profileLoading && completion.percentage < 100 && (
            <Link to="/profile" className="dash-hero-cta">
              {profile ? "Complete your profile" : "Create your profile"}
              <NavIcon name="arrow" size={14} />
            </Link>
          )}
        </div>
      </section>

      {/* 3. Overview cards */}
      <section className="dash-stats" aria-label="Overview">
        {overviewCards.map((card) => (
          <Link
            key={card.label}
            to={card.to}
            className={`dash-stat-card ${card.muted ? "dash-stat-muted" : ""}`.trim()}
          >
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
            subtitle="Roadmap completion for your active career goals"
            icon="trend"
            actionLabel="View roadmap"
            actionTo="/learning-roadmap"
          >
            {goalProgressList.length === 0 ? (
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
                ? `Next steps for ${roadmapPreview.goal.targetRole}`
                : "Your upcoming learning tasks"
            }
            icon="roadmap"
            actionLabel="Open roadmap"
            actionTo="/learning-roadmap"
          >
            {!roadmapPreview.goal ? (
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

          {/* 5. Recommended opportunities */}
          <DashboardPanel
            title="Recommended Career Opportunities"
            subtitle="Personalised role and opportunity suggestions"
            icon="explorer"
          >
            <DashboardEmptyState
              badge="Coming soon"
              title="Recommendations are not available yet"
              description={
                profile?.target_role
                  ? `Once Career Explorer launches, opportunities matching your target role (${profile.target_role}) and skills will appear here.`
                  : "Once Career Explorer launches, opportunities matching your profile and skills will appear here."
              }
              actionLabel="Preview Career Explorer"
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
            {upcomingDeadlines.length === 0 ? (
              <DashboardEmptyState
                title="Nothing scheduled"
                description="Goal target dates will appear here. Interview reminders arrive with Mock Interviews."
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
            subtitle="Your latest job and internship activity"
            icon="applications"
          >
            <DashboardEmptyState
              badge="Coming soon"
              title="No application activity"
              description="The Application Tracker is not available yet. Your applications will be listed here once it launches."
            />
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
        Profile data is synced with your CareerMind account. Skills, goals, and
        roadmap tasks are currently saved on this device.
      </p>
    </div>
  );
}

export default Dashboard;
