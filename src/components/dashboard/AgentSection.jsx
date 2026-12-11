const defaultAgents = [
  "Profile Agent",
  "Resume Agent",
  "Skill Intelligence Agent",
  "Job Research Agent",
  "Learning Agent",
  "Interview Agent",
];

function AgentSection({
  title = "Your AI Career Team",
  subtitle = "Specialized agents we'll build in upcoming phases.",
  agents = defaultAgents,
  note = "These agents are planned modules, not active yet.",
}) {
  return (
    <section className="agent-section">
      <h2>{title}</h2>
      <p>{subtitle}</p>
      <div className="agent-list">
        {agents.map((agent) => (
          <span key={agent}>{agent}</span>
        ))}
      </div>
      <small>{note}</small>
    </section>
  );
}

export default AgentSection;
