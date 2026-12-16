import { Link } from "react-router-dom";
import NavIcon from "../layout/NavIcon";

export function DashboardPanel({
  title,
  subtitle,
  icon,
  actionLabel,
  actionTo,
  className = "",
  children,
}) {
  return (
    <section className={`dash-panel ${className}`.trim()}>
      <header className="dash-panel-header">
        <div className="dash-panel-heading">
          {icon && (
            <span className="dash-panel-icon">
              <NavIcon name={icon} size={17} />
            </span>
          )}
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
        </div>
        {actionLabel && actionTo && (
          <Link to={actionTo} className="dash-panel-link">
            {actionLabel}
            <NavIcon name="arrow" size={14} />
          </Link>
        )}
      </header>
      <div className="dash-panel-body">{children}</div>
    </section>
  );
}

export function DashboardEmptyState({ title, description, badge, actionLabel, actionTo }) {
  return (
    <div className="dash-empty">
      {badge && <span className="dash-empty-badge">{badge}</span>}
      <h3>{title}</h3>
      <p>{description}</p>
      {actionLabel && actionTo && (
        <Link to={actionTo} className="dash-empty-action">
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
