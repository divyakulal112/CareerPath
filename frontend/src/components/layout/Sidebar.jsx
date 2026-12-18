import { NavLink } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { STUDENT_NAV_SECTIONS } from "../../config/studentNavigation";
import NavIcon from "./NavIcon";

function Sidebar({
  sections = STUDENT_NAV_SECTIONS,
  isOpen = false,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
}) {
  return (
    <aside
      id="student-sidebar"
      className={`sidebar ${isOpen ? "sidebar-open" : ""} ${
        isCollapsed ? "is-collapsed" : ""
      }`.trim()}
      aria-label="Student navigation"
    >
      <div className="sidebar-header">
        <div className="sidebar-brand-wrap">
          <span className="sidebar-brand-mark" aria-hidden="true">
            CM
          </span>
          {!isCollapsed && (
            <h2 className="logo">
              Career<span>Mind.</span>
            </h2>
          )}
        </div>

        {onToggleCollapse && (
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? (
              <PanelLeftOpen size={15} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={15} aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          className="sidebar-close-btn"
          onClick={onClose}
          aria-label="Close navigation menu"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <nav className="sidebar-nav">
        {sections.map((section) => (
          <div className="nav-section" key={section.title}>
            {!isCollapsed && <p className="menu-label">{section.title}</p>}
            {section.items.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onClose}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `nav-item ${isActive ? "active" : ""}`.trim()
                }
              >
                <NavIcon name={item.icon} size={17} className="nav-item-icon" />
                {!isCollapsed && (
                  <>
                    <span className="nav-item-label">{item.label}</span>
                    {item.comingSoon && (
                      <span className="nav-soon-badge" title="Not available yet">
                        Soon
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      {!isCollapsed && (
        <div className="sidebar-bottom">
          <p>Career Workspace</p>
          <small>AI-guided career readiness &amp; placement prep.</small>
        </div>
      )}
    </aside>
  );
}

export default Sidebar;
