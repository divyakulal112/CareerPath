import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { STUDENT_NAV_SECTIONS } from "../../config/studentNavigation";
import { useAuth } from "../../context/AuthContext";
import NavIcon from "./NavIcon";

function Sidebar({
  sections = STUDENT_NAV_SECTIONS,
  isOpen = false,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
}) {
  const auth = useAuth();
  const [tooltip, setTooltip] = useState(null);

  const userEmail = auth?.user?.email || "";
  const displayName =
    auth?.user?.user_metadata?.full_name?.trim() ||
    userEmail.split("@")[0] ||
    "Student";
  const initial = (displayName[0] || "S").toUpperCase();

  function showTooltip(event, label, sublabel) {
    if (!isCollapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      sublabel: sublabel || "",
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  }

  function hideTooltip() {
    setTooltip(null);
  }

  return (
    <aside
      id="student-sidebar"
      className={`sidebar ${isOpen ? "sidebar-open" : ""} ${
        isCollapsed ? "is-collapsed" : ""
      }`.trim()}
      aria-label="Student navigation"
      onScroll={hideTooltip}
    >
      <div className="sidebar-header">
        <Link
          to="/dashboard"
          className="sidebar-brand-wrap"
          onClick={onClose}
          aria-label="CareerMind Dashboard"
          onMouseEnter={(e) => showTooltip(e, "CareerMind", "Student Workspace")}
          onMouseLeave={hideTooltip}
        >
          <span className="sidebar-brand-mark" aria-hidden="true">
            CM
          </span>
          {!isCollapsed && (
            <h2 className="logo">
              Career<span>Mind.</span>
            </h2>
          )}
        </Link>

        {onToggleCollapse && (
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => {
              hideTooltip();
              onToggleCollapse();
            }}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-pressed={isCollapsed}
            onMouseEnter={(e) =>
              showTooltip(e, isCollapsed ? "Expand sidebar" : "Collapse sidebar")
            }
            onMouseLeave={hideTooltip}
            onFocus={(e) =>
              showTooltip(e, isCollapsed ? "Expand sidebar" : "Collapse sidebar")
            }
            onBlur={hideTooltip}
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
                onClick={() => {
                  hideTooltip();
                  onClose?.();
                }}
                aria-label={isCollapsed ? item.label : undefined}
                onMouseEnter={(e) => showTooltip(e, item.label, section.title)}
                onMouseLeave={hideTooltip}
                onFocus={(e) => showTooltip(e, item.label, section.title)}
                onBlur={hideTooltip}
                className={({ isActive }) =>
                  `nav-item ${isActive ? "active" : ""}`.trim()
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="nav-active-rail" aria-hidden="true" />
                    )}
                    <NavIcon
                      name={item.icon}
                      size={17}
                      className="nav-item-icon"
                    />
                    {!isCollapsed && (
                      <>
                        <span className="nav-item-label">{item.label}</span>
                        {item.comingSoon && (
                          <span
                            className="nav-soon-badge"
                            title="Not available yet"
                          >
                            Soon
                          </span>
                        )}
                      </>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <Link
        to="/profile"
        className="sidebar-user-card"
        onClick={() => {
          hideTooltip();
          onClose?.();
        }}
        aria-label={
          isCollapsed ? `My Profile — ${displayName}` : undefined
        }
        onMouseEnter={(e) =>
          showTooltip(e, displayName, userEmail || "Student Workspace")
        }
        onMouseLeave={hideTooltip}
        onFocus={(e) =>
          showTooltip(e, displayName, userEmail || "Student Workspace")
        }
        onBlur={hideTooltip}
      >
        <span className="sidebar-user-avatar" aria-hidden="true">
          {initial}
        </span>
        {!isCollapsed && (
          <div className="sidebar-user-meta">
            <strong>{displayName}</strong>
            <span>{userEmail || "Student Workspace"}</span>
          </div>
        )}
      </Link>

      {isCollapsed && tooltip && (
        <div
          className="cm-sidebar-tooltip"
          role="tooltip"
          style={{ top: `${tooltip.top}px`, left: `${tooltip.left}px` }}
        >
          <span className="cm-sidebar-tooltip-title">{tooltip.label}</span>
          {tooltip.sublabel && (
            <span className="cm-sidebar-tooltip-sub">{tooltip.sublabel}</span>
          )}
        </div>
      )}
    </aside>
  );
}

export default Sidebar;
