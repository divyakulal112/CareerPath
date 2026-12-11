import WelcomeBanner from "../components/dashboard/WelcomeBanner";

const settingsAreas = [
  {
    number: "01",
    title: "Account Details",
    description: "Manage your display name, email preferences, and workspace identity.",
  },
  {
    number: "02",
    title: "Workspace Preferences",
    description: "Customize how your CareerMind overview and navigation behave.",
  },
  {
    number: "03",
    title: "Privacy & Data",
    description: "Review how your profile, goals, and resume data are stored once connected.",
  },
];

function Settings() {
  return (
    <>
      <WelcomeBanner
        eyebrow="WORKSPACE PREFERENCES"
        title="Settings"
        description="Review your CareerMind workspace preferences and upcoming account configuration options."
      />

      <section className="next-section">
        <h2>Workspace configuration</h2>
        <p>Preference controls will become interactive as backend persistence is added.</p>

        <div className="action-grid">
          {settingsAreas.map((area) => (
            <div className="action-card" key={area.number}>
              <span>{area.number}</span>
              <h3>{area.title}</h3>
              <p>{area.description}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export default Settings;
