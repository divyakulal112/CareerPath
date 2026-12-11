function WelcomeBanner({
  eyebrow = "YOUR PERSONAL AI CAREER COMPANION",
  title = "Welcome to CareerMind! 👋",
  description = "Your career journey starts here. Let's discover your potential and build your future.",
}) {
  return (
    <section className="welcome">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p>{description}</p>
    </section>
  );
}

export default WelcomeBanner;
