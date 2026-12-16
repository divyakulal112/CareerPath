import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import Topbar from "../components/layout/Topbar";
import { useAuth } from "../context/AuthContext";

const adminOverviewStats = [
  {
    title: "Portal Access",
    value: "Admin",
    description: "Verified via Supabase user_roles",
  },
  {
    title: "Student Management",
    value: "Ready",
    description: "Monitor student profiles and progress",
  },
  {
    title: "Placement Overview",
    value: "Ready",
    description: "Track student placement readiness",
  },
];

export default function AdminDashboard() {
  const { user } = useAuth();

  return (
    <div className="admin-shell">
      <main className="main-content admin-main">
        <Topbar activePage="Admin Dashboard" userInitial="A" />

        <WelcomeBanner
          eyebrow="COLLEGE ADMINISTRATOR PORTAL"
          title="Welcome to CareerMind Admin Dashboard"
          description={
            user?.email
              ? `Signed in as ${user.email}. Review student readiness and placement workflows from your administrator portal.`
              : "College Administrator Portal"
          }
        />

        <StatsCards title="Administrator Overview" stats={adminOverviewStats} />

        <section className="next-section">
          <h2>Administration Modules</h2>
          <p>Core workflows reserved for verified college administrators.</p>

          <div className="action-grid admin-action-grid">
            <div className="action-card">
              <span>01</span>
              <h3>Student Management</h3>
              <p>Monitor student profiles and progress.</p>
            </div>

            <div className="action-card">
              <span>02</span>
              <h3>Placement Overview</h3>
              <p>Track student placement readiness.</p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
