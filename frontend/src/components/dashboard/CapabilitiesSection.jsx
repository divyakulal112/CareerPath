import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import "../../styles/capabilitiesSection.css";

const CAPABILITY_CARDS = [
  {
    id: "signals",
    index: "01",
    title: "Real-Time Skill Tracking",
    description:
      "Track skills, proficiency levels, and learning progress across every career milestone.",
    to: "/skills",
    cta: "Manage skills",
    glyph: "radar",
  },
  {
    id: "insights",
    index: "02",
    title: "AI Career Insights",
    description:
      "Turn skill gaps and career goals into actionable, role-aligned recommendations.",
    to: "/career-explorer",
    cta: "Explore careers",
    glyph: "bars",
  },
  {
    id: "reports",
    index: "03",
    title: "Career Progress Reports",
    description:
      "Review clear summaries of your career development, roadmap progress, and achievements.",
    to: "/achievements",
    cta: "View milestones",
    glyph: "sheets",
  },
];

function CapabilityGlyph({ type }) {
  if (type === "radar") {
    return (
      <svg
        viewBox="0 0 180 110"
        className="cap-glyph-svg"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="capAmberOrb" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffc24a" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#e9931e" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#a85a0c" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="90" cy="55" r="42" className="cap-wire cap-wire-faint" />
        <circle cx="90" cy="55" r="29" className="cap-wire cap-wire-mid" />
        <circle cx="90" cy="55" r="16" className="cap-wire cap-wire-bright" />
        <line x1="90" y1="55" x2="122" y2="29" className="cap-wire cap-wire-bright" />
        <circle cx="90" cy="55" r="14" fill="url(#capAmberOrb)" />
        <circle cx="90" cy="55" r="3.5" fill="#ffd98a" />
        <circle cx="122" cy="29" r="3" fill="#ffc24a" className="cap-node-pulse" />
      </svg>
    );
  }

  if (type === "bars") {
    return (
      <svg
        viewBox="0 0 180 110"
        className="cap-glyph-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="capBarGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffc24a" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#a85a0c" stopOpacity="0.18" />
          </linearGradient>
        </defs>
        <rect x="38" y="54" width="12" height="34" rx="3" fill="url(#capBarGrad)" className="cap-wire-fill" />
        <rect x="56" y="40" width="12" height="48" rx="3" fill="url(#capBarGrad)" className="cap-wire-fill" />
        <rect x="74" y="26" width="12" height="62" rx="3" fill="url(#capBarGrad)" className="cap-wire-fill" />
        <circle cx="114" cy="58" r="21" className="cap-wire cap-wire-mid" />
        <circle cx="128" cy="52" r="17" className="cap-wire cap-wire-bright" />
        <line x1="104" y1="22" x2="116" y2="22" className="cap-wire cap-wire-bright" />
        <line x1="120" y1="22" x2="130" y2="22" className="cap-wire cap-wire-mid" />
        <line x1="134" y1="22" x2="142" y2="22" className="cap-wire cap-wire-faint" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 180 110"
      className="cap-glyph-svg"
      aria-hidden="true"
    >
      <rect x="46" y="26" width="70" height="58" rx="6" className="cap-sheet cap-sheet-back" />
      <rect x="56" y="20" width="70" height="58" rx="6" className="cap-sheet cap-sheet-mid" />
      <rect x="66" y="14" width="70" height="58" rx="6" className="cap-sheet cap-sheet-front" />
      <line x1="78" y1="30" x2="116" y2="30" className="cap-wire cap-wire-bright" />
      <line x1="78" y1="41" x2="124" y2="41" className="cap-wire cap-wire-mid" />
      <line x1="78" y1="52" x2="110" y2="52" className="cap-wire cap-wire-faint" />
    </svg>
  );
}

function CapabilitiesSection() {
  return (
    <section
      className="cap-section"
      aria-labelledby="cap-section-heading"
    >
      <div className="cap-strip" aria-hidden="true">
        <span className="cap-strip-left">
          <span>01</span>
          <span className="cap-strip-rule" />
        </span>
        <span className="cap-strip-center">{"// Capabilities"}</span>
        <span className="cap-strip-right">Full Visibility</span>
      </div>

      <div className="cap-header">
        <h2 id="cap-section-heading" className="cap-headline">
          <span className="cap-amber-word">Clarity</span> across every career layer
        </h2>
        <p className="cap-lede">
          A unified view of your career readiness. Track skill growth, uncover
          opportunities, and measure progress in one workspace.
        </p>
      </div>

      <div className="cap-grid">
        {CAPABILITY_CARDS.map((card, idx) => (
          <Link
            key={card.id}
            to={card.to}
            className="cap-card cm-stagger"
            style={{ "--stagger-index": idx }}
          >
            <div className="cap-stage">
              <CapabilityGlyph type={card.glyph} />
            </div>
            <div className="cap-body">
              <div className="cap-body-top">
                <h3>{card.title}</h3>
                <ArrowUpRight size={15} className="cap-card-arrow" aria-hidden="true" />
              </div>
              <p>{card.description}</p>
              <span className="cap-card-cta">{card.cta}</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export default CapabilitiesSection;
