import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import AgentSection from "../components/dashboard/AgentSection";

const defaultGettingStartedSteps = [
  {
    number: "01",
    title: "Build your profile",
    description: "Tell us about your education and interests.",
  },
  {
    number: "02",
    title: "Add your skills",
    description: "Identify the skills you already have.",
  },
  {
    number: "03",
    title: "Set career goals",
    description: "Choose the career path you want to explore.",
  },
];

function Dashboard({
  stats,
  gettingStartedSteps = defaultGettingStartedSteps,
  agents,
}) {
  return (
    <>
      <WelcomeBanner />

      <StatsCards stats={stats} />

      <section className="next-section">
        <h2>Let's get started</h2>
        <p>Complete these steps to personalize your career experience.</p>

        <div className="action-grid">
          {gettingStartedSteps.map((step) => (
            <div className="action-card" key={step.number}>
              <span>{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </div>
          ))}
        </div>
      </section>

      <AgentSection agents={agents} />
    </>
  );
}

export default Dashboard;
