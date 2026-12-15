function AuthShowcasePanel({
  eyebrow = "AI-POWERED CAREER GUIDANCE",
  heading = "Your Career Journey Starts Here.",
  description = "Discover your strengths, organize your skills, and build a clear roadmap toward the career you want with CareerMind.",
  highlights = [
    "Personalized Roadmaps",
    "Skill Tracking",
    "Goal Milestones",
  ],
}) {
  return (
    <section className="auth-brand-panel" aria-label="CareerMind overview">
      <div className="auth-decor-orb auth-decor-orb-one" aria-hidden="true" />
      <div className="auth-decor-orb auth-decor-orb-two" aria-hidden="true" />

      <div className="auth-brand-header">
        <div className="auth-logo-row">
          <div className="auth-logo-mark" aria-hidden="true">
            CM
          </div>
          <span className="auth-logo-text">
            Career<span>Mind.</span>
          </span>
        </div>

        <span className="auth-eyebrow">{eyebrow}</span>
        <h1>{heading}</h1>
        <p className="auth-brand-subtitle">{description}</p>
      </div>

      <div className="auth-illustration-wrap" aria-hidden="true">
        <svg
          className="auth-illustration-svg"
          viewBox="0 0 420 230"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="cmCardGrad" x1="0" y1="0" x2="420" y2="230" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EFEAFF" />
              <stop offset="100%" stopColor="#E4EEFF" />
            </linearGradient>
            <linearGradient id="cmBarGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7C65D6" />
              <stop offset="100%" stopColor="#6D89EE" />
            </linearGradient>
          </defs>

          <rect x="8" y="8" width="404" height="214" rx="18" fill="url(#cmCardGrad)" />

          {/* Main Dashboard Card */}
          <rect x="28" y="28" width="236" height="174" rx="14" fill="#FFFFFF" />
          <rect x="44" y="46" width="84" height="10" rx="5" fill="#7D68D4" fillOpacity="0.24" />
          <rect x="44" y="64" width="142" height="12" rx="6" fill="#1C203C" fillOpacity="0.85" />

          {/* Progress Bar */}
          <rect x="44" y="92" width="204" height="10" rx="5" fill="#EFEBFD" />
          <rect x="44" y="92" width="146" height="10" rx="5" fill="url(#cmBarGrad)" />

          {/* Career Growth Chart */}
          <rect x="44" y="118" width="204" height="66" rx="10" fill="#F8F7FE" />
          <path
            d="M58 166 L102 148 L142 154 L186 132 L232 126"
            stroke="url(#cmBarGrad)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="102" cy="148" r="4.5" fill="#7C65D6" />
          <circle cx="142" cy="154" r="4.5" fill="#7476E2" />
          <circle cx="186" cy="132" r="4.5" fill="#6D89EE" />
          <circle cx="232" cy="126" r="5.5" fill="#287A54" />

          {/* Floating Milestone Card */}
          <rect x="278" y="34" width="116" height="78" rx="14" fill="#FFFFFF" />
          <circle cx="300" cy="56" r="11" fill="#ECE7FD" />
          <path
            d="M295.5 56 L298.8 59.3 L305 53"
            stroke="#6E57C6"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="318" y="49" width="60" height="7" rx="3.5" fill="#1C203C" fillOpacity="0.82" />
          <rect x="318" y="61" width="44" height="6" rx="3" fill="#8B8EAC" fillOpacity="0.55" />
          <rect x="290" y="82" width="90" height="16" rx="8" fill="#EEF4FF" />
          <rect x="300" y="88" width="54" height="4" rx="2" fill="#5A7AD8" />

          {/* Student / Tech Workspace Card */}
          <rect x="278" y="124" width="116" height="78" rx="14" fill="#FFFFFF" />
          <rect x="292" y="140" width="88" height="34" rx="7" fill="#F2EFFE" />
          <rect x="302" y="149" width="44" height="5" rx="2.5" fill="#7660C4" />
          <rect x="302" y="159" width="64" height="4" rx="2" fill="#9A91CE" />
          <path
            d="M286 178 H386 L392 186 H280 L286 178 Z"
            fill="#DCE6FF"
          />
        </svg>
      </div>

      <div className="auth-feature-chips">
        {highlights.map((item) => (
          <span className="auth-feature-chip" key={item}>
            {item}
          </span>
        ))}
      </div>
    </section>
  );
}

export default AuthShowcasePanel;
