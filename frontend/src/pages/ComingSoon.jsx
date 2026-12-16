import { Link } from "react-router-dom";
import NavIcon from "../components/layout/NavIcon";

function ComingSoon({ title, eyebrow, description, capabilities = [], icon = "dashboard" }) {
  return (
    <section className="coming-soon-page">
      <div className="coming-soon-card">
        <div className="coming-soon-icon">
          <NavIcon name={icon} size={26} />
        </div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <span className="coming-soon-badge">Not available yet</span>
        <p className="coming-soon-description">{description}</p>

        {capabilities.length > 0 && (
          <div className="coming-soon-planned">
            <span className="summary-label">Planned for this module</span>
            <ul>
              {capabilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="coming-soon-note">
          This module is on the CareerMind roadmap. No data is collected here yet.
        </p>

        <Link to="/dashboard" className="btn-secondary coming-soon-back">
          Back to Dashboard
        </Link>
      </div>
    </section>
  );
}

export default ComingSoon;
