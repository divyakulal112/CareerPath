const defaultStats = [
  { title: "Skills Added", value: "0", description: "Start adding your skills" },
  { title: "Career Goals", value: "0", description: "Define your future goals" },
  { title: "Resume Status", value: "Pending", description: "Upload your resume" },
];

function StatsCards({
  title = "Your Overview",
  stats = defaultStats,
  gridClassName = "",
}) {
  return (
    <>
      <h2 className="section-title">{title}</h2>

      <section className={`stats-grid ${gridClassName}`.trim()}>
        {stats.map((stat) => (
          <article className="stat-card" key={stat.title}>
            <p>{stat.title}</p>
            <h2>{stat.value}</h2>
            <small>{stat.description}</small>
          </article>
        ))}
      </section>
    </>
  );
}

export default StatsCards;
