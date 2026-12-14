import { useEffect, useState } from "react";
import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import AgentSection from "../components/dashboard/AgentSection";
import BackendStatusSection from "../components/dashboard/BackendStatusSection";
import { getCareerData } from "../services/api";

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
  const [careerData, setCareerData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchCareerOverview() {
      try {
        const data = await getCareerData({ signal: controller.signal });
        if (!controller.signal.aborted) {
          setCareerData(data);
          setError(null);
          setIsLoading(false);
        }
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        setCareerData(null);
        setError(
          "Unable to connect to the CareerMind backend. Make sure FastAPI is running on http://127.0.0.1:8000."
        );
        setIsLoading(false);
      }
    }

    fetchCareerOverview();

    return () => {
      controller.abort();
    };
  }, [reloadCount]);

  function handleRetry() {
    setIsLoading(true);
    setError(null);
    setReloadCount((prev) => prev + 1);
  }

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

      <BackendStatusSection
        careerData={careerData}
        isLoading={isLoading}
        error={error}
        onRetry={handleRetry}
      />

      <AgentSection agents={agents} />
    </>
  );
}

export default Dashboard;
