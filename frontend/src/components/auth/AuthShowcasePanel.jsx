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
            <linearGradient id="cmDarkCanvas" x1="0" y1="0" x2="420" y2="230" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#14141c" />
              <stop offset="100%" stopColor="#0d0d13" />
            </linearGradient>
            <linearGradient id="cmBarGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7c6cf6" />
              <stop offset="100%" stopColor="#60a5fa" />
            </linearGradient>
          </defs>

          <rect x="4" y="4" width="412" height="222" rx="14" fill="url(#cmDarkCanvas)" stroke="rgba(255,255,255,0.08)" />

          {/* Main Dashboard Card */}
          <rect x="22" y="24" width="242" height="182" rx="12" fill="#17171f" stroke="rgba(255,255,255,0.08)" />
          <rect x="38" y="42" width="84" height="9" rx="4.5" fill="#7c6cf6" fillOpacity="0.32" />
          <rect x="38" y="60" width="146" height="11" rx="5.5" fill="#f4f4f6" fillOpacity="0.88" />

          {/* Progress Bar */}
          <rect x="38" y="88" width="208" height="8" rx="4" fill="#232330" />
          <rect x="38" y="88" width="152" height="8" rx="4" fill="url(#cmBarGrad)" />

          {/* Career Growth Chart */}
          <rect x="38" y="112" width="208" height="76" rx="10" fill="#111116" stroke="rgba(255,255,255,0.06)" />
          <path
            d="M54 168 L98 148 L140 155 L186 130 L230 123"
            stroke="url(#cmBarGrad)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="98" cy="148" r="4" fill="#7c6cf6" />
          <circle cx="140" cy="155" r="4" fill="#8f80ff" />
          <circle cx="186" cy="130" r="4" fill="#60a5fa" />
          <circle cx="230" cy="123" r="5" fill="#34d399" />

          {/* Floating Milestone Card */}
          <rect x="278" y="28" width="120" height="82" rx="12" fill="#17171f" stroke="rgba(255,255,255,0.08)" />
          <circle cx="300" cy="52" r="11" fill="rgba(16,185,129,0.16)" stroke="rgba(52,211,153,0.35)" />
          <path
            d="M295.5 52 L298.8 55.3 L305 49"
            stroke="#6ee7b7"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="319" y="45" width="64" height="7" rx="3.5" fill="#f4f4f6" fillOpacity="0.85" />
          <rect x="319" y="57" width="46" height="5.5" rx="2.75" fill="#a1a1b0" fillOpacity="0.55" />
          <rect x="290" y="79" width="96" height="17" rx="8.5" fill="rgba(124,108,246,0.16)" stroke="rgba(124,108,246,0.3)" />
          <rect x="302" y="85.5" width="58" height="4" rx="2" fill="#c7befd" />

          {/* Student / AI Readiness Card */}
          <rect x="278" y="122" width="120" height="82" rx="12" fill="#17171f" stroke="rgba(255,255,255,0.08)" />
          <rect x="292" y="138" width="92" height="36" rx="7" fill="#111116" stroke="rgba(255,255,255,0.06)" />
          <rect x="302" y="148" width="48" height="5" rx="2.5" fill="#7c6cf6" />
          <rect x="302" y="159" width="68" height="4" rx="2" fill="#a1a1b0" fillOpacity="0.55" />
          <rect x="292" y="182" width="92" height="7" rx="3.5" fill="rgba(96,165,250,0.22)" />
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
