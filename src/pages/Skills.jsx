import WelcomeBanner from "../components/dashboard/WelcomeBanner";
import StatsCards from "../components/dashboard/StatsCards";
import AgentSection from "../components/dashboard/AgentSection";

const skillsStats = [
  { title: "Technical Skills", value: "0", description: "Core languages and methods" },
  { title: "Soft Skills", value: "0", description: "Collaboration and communication" },
  { title: "Focus Areas", value: "0", description: "Skills you plan to strengthen" },
];

const skillCategories = [
  {
    number: "01",
    title: "Core Technical Skills",
    description: "Document programming languages, domain knowledge, and analytical skills.",
  },
  {
    number: "02",
    title: "Tools & Frameworks",
    description: "List software, libraries, and platforms you use regularly.",
  },
  {
    number: "03",
    title: "Communication & Leadership",
    description: "Highlight teamwork, writing, presentation, and mentoring strengths.",
  },
];

function Skills() {
  return (
    <>
      <WelcomeBanner
        eyebrow="SKILL INVENTORY"
        title="My Skills"
        description="Track your technical and transferable strengths and identify areas where you want to grow next."
      />

      <StatsCards title="Skills Overview" stats={skillsStats} />

      <section className="next-section">
        <h2>Skill categories to organize</h2>
        <p>Group your abilities clearly to support resume building and goal planning.</p>

        <div className="action-grid">
          {skillCategories.map((category) => (
            <div className="action-card" key={category.number}>
              <span>{category.number}</span>
              <h3>{category.title}</h3>
              <p>{category.description}</p>
            </div>
          ))}
        </div>
      </section>

      <AgentSection
        title="Upcoming Skill Support"
        subtitle="Planned modules for skill gap tracking in upcoming phases."
        agents={["Skill Intelligence Agent", "Learning Agent"]}
        note="Skill intelligence modules are planned and not active yet."
      />
    </>
  );
}

export default Skills;
