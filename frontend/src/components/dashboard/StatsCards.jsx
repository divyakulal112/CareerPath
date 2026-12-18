import { AnimatedCounter, SpotlightCard } from "../ui";

const defaultStats = [
  { title: "Skills Added", value: "0", description: "Start adding your skills" },
  { title: "Career Goals", value: "0", description: "Define your future goals" },
  { title: "Resume Status", value: "Pending", description: "Upload your resume" },
];

function renderStatValue(rawValue) {
  const str = String(rawValue ?? "").trim();
  const match = /^(\d+(?:\.\d+)?)(%)?$/.exec(str);
  if (!match) return str;
  const num = Number(match[1]);
  const suffix = match[2] || "";
  const decimals = match[1].includes(".") ? 1 : 0;
  return <AnimatedCounter value={num} suffix={suffix} decimals={decimals} />;
}

function StatsCards({
  title = "Your Overview",
  stats = defaultStats,
  gridClassName = "",
}) {
  return (
    <>
      <h2 className="section-title">{title}</h2>

      <section className={`stats-grid ${gridClassName}`.trim()}>
        {stats.map((stat, idx) => (
          <SpotlightCard
            as="article"
            interactive
            className="stat-card cm-stagger"
            style={{ "--stagger-index": idx }}
            key={stat.title}
          >
            <p>{stat.title}</p>
            <h2>{renderStatValue(stat.value)}</h2>
            <small>{stat.description}</small>
          </SpotlightCard>
        ))}
      </section>
    </>
  );
}

export default StatsCards;
