import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";

const goalStats = [
  { title: "Target Roles", value: "0", description: "Roles you are aiming toward" },
  { title: "Short-Term Milestones", value: "0", description: "Next 3 to 6 month objectives" },
  { title: "Long-Term Vision", value: "Pending", description: "Define your broader direction" },
];

const goalPillars = [
  {
    number: "01",
    title: "Target Roles",
    description: "Clarify specific job titles and responsibilities you want to pursue.",
  },
  {
    number: "02",
    title: "Industry Focus",
    description: "Explore sectors and company stages that match your values.",
  },
  {
    number: "03",
    title: "Growth Timeline",
    description: "Break big ambitions into steady, manageable milestones.",
  },
];

function CareerGoals() {
  return (
    <>
      <WelcomeBanner
        eyebrow="DIRECTION & MILESTONES"
        title="Career Goals"
        description="Clarify your target roles, preferred industries, and short-term milestones as you map your next steps."
      />

      <StatsCards title="Goal Summary" stats={goalStats} />

      <section className="next-section">
        <h2>Planning your direction</h2>
        <p>Turn long-term career aspirations into clear focus areas.</p>

        <div className="action-grid">
          {goalPillars.map((pillar) => (
            <div className="action-card" key={pillar.number}>
              <span>{pillar.number}</span>
              <h3>{pillar.title}</h3>
              <p>{pillar.description}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

export default CareerGoals;
