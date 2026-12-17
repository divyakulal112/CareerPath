import { Link } from "react-router-dom";
import { ArrowLeft, Clock } from "lucide-react";

function AdminEmptyModule({
  eyebrow = "ADMINISTRATION MODULE",
  title,
  description,
  icon: IconComponent,
  plannedScope = [],
}) {
  return (
    <div className="admin-page">
      <header className="admin-page-header">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="admin-page-subtitle">{description}</p>
      </header>

      <section className="admin-empty-card" aria-label={`${title} status`}>
        <div className="admin-empty-top">
          {IconComponent && (
            <span className="admin-empty-icon" aria-hidden="true">
              <IconComponent size={22} />
            </span>
          )}
          <span className="admin-status-tag">
            <Clock size={13} aria-hidden="true" />
            Not available yet
          </span>
        </div>

        <h2>{title} is not implemented yet</h2>
        <p className="admin-empty-copy">
          This module is scheduled for backend and frontend implementation. No
          placeholder metrics or simulated records are displayed here.
        </p>

        {plannedScope.length > 0 && (
          <div className="admin-planned-box">
            <h3>Planned capabilities</h3>
            <ul>
              {plannedScope.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="admin-empty-footer">
          <Link to="/admin" className="admin-back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Admin Dashboard
          </Link>
        </div>
      </section>
    </div>
  );
}

export default AdminEmptyModule;
