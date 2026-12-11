import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";

const profileStats = [
  { title: "Education", value: "Not added", description: "Add your academic background" },
  { title: "Experience", value: "Not added", description: "Share internships or roles" },
  { title: "Interests", value: "0 selected", description: "Highlight fields you want to explore" },
];

const profileSections = [
  {
    number: "01",
    title: "Academic Background",
    description: "Capture your degree, coursework, and certifications in one place.",
  },
  {
    number: "02",
    title: "Work & Projects",
    description: "Summarize internships, part-time roles, and portfolio projects.",
  },
  {
    number: "03",
    title: "Career Interests",
    description: "Note the industries, domains, and work environments you prefer.",
  },
];

function Profile() {
  return (
    <>
      <WelcomeBanner
        eyebrow="PERSONAL PROFILE"
        title="My Profile"
        description="Organize your background, education, and career interests so CareerMind can tailor your workspace."
      />

      <StatsCards title="Profile Snapshot" stats={profileStats} />

      <section className="next-section">
        <h2>What goes in your profile</h2>
        <p>Keep your foundational background organized as your career grows.</p>

        <div className="action-grid">
          {profileSections.map((section) => (
            <div className="action-card" key={section.number}>
              <span>{section.number}</span>
              <h3>{section.title}</h3>
              <p>{section.description}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export default Profile;
