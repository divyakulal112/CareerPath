import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import AgentSection from "../components/dashboard/AgentSection";

const resumeStats = [
  { title: "Current Draft", value: "Pending", description: "No resume uploaded yet" },
  { title: "Versions Saved", value: "0", description: "Tailor versions per role" },
  { title: "Last Reviewed", value: "Not yet", description: "Prepare your first draft" },
];

const resumeChecklist = [
  {
    number: "01",
    title: "Contact & Summary",
    description: "Present a concise headline and clear contact details at the top.",
  },
  {
    number: "02",
    title: "Impact & Experience",
    description: "Focus on measurable outcomes, projects, and responsibilities.",
  },
  {
    number: "03",
    title: "Education & Skills",
    description: "Align your qualifications and tools with the roles you target.",
  },
];

function Resume() {
  return (
    <>
      <WelcomeBanner
        eyebrow="APPLICATION READINESS"
        title="My Resume"
        description="Prepare and organize your resume drafts so they are ready to tailor for future opportunities."
      />

      <StatsCards title="Resume Status" stats={resumeStats} />

      <section className="next-section">
        <h2>Resume preparation checklist</h2>
        <p>Key sections to refine before sharing applications.</p>

        <div className="action-grid">
          {resumeChecklist.map((item) => (
            <div className="action-card" key={item.number}>
              <span>{item.number}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      <AgentSection
        title="Upcoming Resume Support"
        subtitle="Planned modules that will assist with resume review in later phases."
        agents={["Resume Agent", "Job Research Agent"]}
        note="Resume review modules are planned and not active yet."
      />
    </>
  );
}

export default Resume;
