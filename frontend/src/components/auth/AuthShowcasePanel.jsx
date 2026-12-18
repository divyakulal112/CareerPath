import { Compass, FileCheck2, Sparkles } from "lucide-react";

const DEFAULT_BENEFITS = [
  {
    icon: Sparkles,
    title: "Real-Time Skill Intelligence",
    detail: "Map technical strengths directly against live industry roles.",
  },
  {
    icon: Compass,
    title: "Guided Career Roadmaps",
    detail: "Turn long-term ambitions into structured, trackable milestones.",
  },
  {
    icon: FileCheck2,
    title: "AI Resume & Interview Prep",
    detail: "Refine ATS resumes and practice role-specific mock interviews.",
  },
];

function AuthShowcasePanel({
  eyebrow = "AI CAREER PLATFORM",
  headingLead = "Navigate your career with",
  headingAccent = "clarity.",
  description = "A unified workspace for students and institutions to track skills, analyze resumes, and accelerate placement readiness.",
  benefits = DEFAULT_BENEFITS,
}) {
  return (
    <aside className="auth-showcase" aria-label="CareerMind platform overview">
      <div className="auth-ambient-glow auth-ambient-top" aria-hidden="true" />
      <div className="auth-ambient-glow auth-ambient-bottom" aria-hidden="true" />
      <div className="auth-grid-guides" aria-hidden="true" />

      <div className="auth-showcase-inner">
        {/* Top Brand Strip */}
        <header className="auth-showcase-top auth-enter-item" style={{ "--enter-delay": "40ms" }}>
          <div className="auth-logo-row">
            <span className="auth-logo-mark" aria-hidden="true">
              CM
            </span>
            <span className="auth-logo-text">
              Career<span>Mind.</span>
            </span>
          </div>
          <span className="auth-mono-tag">{"// "}{eyebrow}</span>
        </header>

        {/* Editorial Headline & Description */}
        <div className="auth-editorial-copy auth-enter-item" style={{ "--enter-delay": "130ms" }}>
          <h1>
            {headingLead}{" "}
            <span className="auth-headline-accent">{headingAccent}</span>
          </h1>
          <p className="auth-brand-subtitle">{description}</p>
        </div>

        {/* Abstract Animated AI / Career Orbital Visual */}
        <div
          className="auth-visual-stage auth-enter-item"
          style={{ "--enter-delay": "220ms" }}
          aria-hidden="true"
        >
          <svg
            className="auth-orbital-svg"
            viewBox="0 0 460 220"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <radialGradient id="authCoreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffc24a" stopOpacity="0.92" />
                <stop offset="40%" stopColor="#e09324" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#e09324" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="authArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#ffc24a" stopOpacity="0.85" />
                <stop offset="60%" stopColor="#e09324" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.15" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal datum line */}
            <line
              x1="28"
              y1="110"
              x2="432"
              y2="110"
              stroke="rgba(255,255,255,0.06)"
              strokeDasharray="3 5"
            />

            {/* Outer slow-rotating orbital ring */}
            <g className="auth-orbit-outer">
              <circle
                cx="230"
                cy="110"
                r="88"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
              <circle
                cx="230"
                cy="110"
                r="88"
                stroke="url(#authArcGrad)"
                strokeWidth="1.4"
                strokeDasharray="96 460"
                strokeLinecap="round"
              />
              <circle cx="318" cy="110" r="3.5" fill="#ffc24a" />
              <circle cx="142" cy="110" r="2.5" fill="#93c5fd" fillOpacity="0.8" />
            </g>

            {/* Middle counter-rotating orbital ring */}
            <g className="auth-orbit-mid">
              <circle
                cx="230"
                cy="110"
                r="58"
                stroke="rgba(224,147,36,0.22)"
                strokeWidth="1"
                strokeDasharray="4 6"
              />
              <circle cx="230" cy="52" r="3" fill="#f6c978" />
              <circle cx="230" cy="168" r="2.5" fill="#34d399" fillOpacity="0.85" />
            </g>

            {/* Inner crisp ring */}
            <circle
              cx="230"
              cy="110"
              r="30"
              stroke="rgba(255,194,74,0.45)"
              strokeWidth="1.2"
            />

            {/* Ambient AI Core */}
            <circle cx="230" cy="110" r="46" fill="url(#authCoreGlow)" className="auth-core-pulse" />
            <circle cx="230" cy="110" r="7" fill="#ffd98a" />

            {/* Telemetry Side Nodes */}
            <g className="auth-side-node auth-float-a">
              <rect
                x="34"
                y="46"
                width="98"
                height="44"
                rx="9"
                fill="rgba(17,17,22,0.85)"
                stroke="rgba(255,255,255,0.09)"
              />
              <circle cx="50" cy="62" r="3.5" fill="#ffc24a" />
              <rect x="61" y="59" width="52" height="5" rx="2.5" fill="rgba(244,244,246,0.75)" />
              <rect x="47" y="74" width="70" height="4" rx="2" fill="rgba(224,147,36,0.35)" />
            </g>

            <g className="auth-side-node auth-float-b">
              <rect
                x="328"
                y="130"
                width="98"
                height="44"
                rx="9"
                fill="rgba(17,17,22,0.85)"
                stroke="rgba(255,255,255,0.09)"
              />
              <circle cx="344" cy="146" r="3.5" fill="#34d399" />
              <rect x="355" y="143" width="54" height="5" rx="2.5" fill="rgba(244,244,246,0.75)" />
              <rect x="341" y="158" width="62" height="4" rx="2" fill="rgba(52,211,153,0.38)" />
            </g>
          </svg>
        </div>

        {/* Three Concise Platform Benefits — Individually Staggered */}
        <ul className="auth-benefits-list">
          {benefits.map((item, idx) => {
            const IconComponent = item.icon;
            return (
              <li
                key={item.title}
                className="auth-benefit-row auth-enter-item"
                style={{ "--enter-delay": `${320 + idx * 110}ms` }}
              >
                <span className="auth-benefit-icon" aria-hidden="true">
                  <IconComponent size={15} />
                </span>
                <div className="auth-benefit-text">
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </aside>
  );
}

export default AuthShowcasePanel;
