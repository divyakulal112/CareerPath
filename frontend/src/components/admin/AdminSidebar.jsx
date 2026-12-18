import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  Briefcase,
  CalendarDays,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  X,
} from "lucide-react";
import { ADMIN_NAV_ITEMS } from "../../config/adminNavigation";
import { useAuth } from "../../context/AuthContext";

const ADMIN_ICONS = {
  dashboard: LayoutDashboard,
  students: Users,
  placements: Briefcase,
  training: CalendarDays,
};

function AdminSidebar({
  items = ADMIN_NAV_ITEMS,
  isOpen = false,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
}) {
  const auth = useAuth();
  const [tooltip, setTooltip] = useState(null);

  const adminEmail = auth?.user?.email || "";
  const displayName =
    auth?.user?.user_metadata?.full_name?.trim() ||
    adminEmail.split("@")[0] ||
    "Administrator";
  const initial = (displayName[0] || "A").toUpperCase();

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
      id="admin-sidebar"
      className={`sidebar admin-sidebar ${isOpen ? "sidebar-open" : ""} ${
        isCollapsed ? "is-collapsed" : ""
      }`.trim()}
      aria-label="Administrator navigation"
      onScroll={hideTooltip}
    >
      <div className="sidebar-header admin-sidebar-header">
        <Link
          to="/admin"
          className="admin-brand-wrap"
          onClick={onClose}
          aria-label="CareerMind Admin Dashboard"
          onMouseEnter={(e) => showTooltip(e, "CareerMind Admin", "Institution Portal")}
          onMouseLeave={hideTooltip}
        >
          <span className="sidebar-brand-mark" aria-hidden="true">
            CM
          </span>
          {!isCollapsed && (
            <>
              <h2 className="logo">
                Career<span>Mind.</span>
              </h2>
              <span className="admin-portal-tag">Admin</span>
            </>
          )}
        </Link>

        {onToggleCollapse && (
          <button
            type="button"
            className="admin-collapse-btn"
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
        <div className="nav-section">
          {!isCollapsed && <p className="menu-label">Administration</p>}
          {items.map((item) => {
            const IconComponent = ADMIN_ICONS[item.icon] || LayoutDashboard;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={Boolean(item.end)}
                onClick={() => {
                  hideTooltip();
                  onClose?.();
                }}
                aria-label={isCollapsed ? item.label : undefined}
                onMouseEnter={(e) => showTooltip(e, item.label, "Administration")}
                onMouseLeave={hideTooltip}
                onFocus={(e) => showTooltip(e, item.label, "Administration")}
                onBlur={hideTooltip}
                className={({ isActive }) =>
                  `nav-item admin-nav-item ${isActive ? "active" : ""}`.trim()
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="nav-active-rail" aria-hidden="true" />
                    )}
                    <IconComponent
                      size={17}
                      className="nav-item-icon"
                      aria-hidden="true"
                    />
                    {!isCollapsed && (
                      <span className="nav-item-label">{item.label}</span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <Link
        to="/admin"
        className="sidebar-user-card"
        onClick={() => {
          hideTooltip();
          onClose?.();
        }}
        aria-label={
          isCollapsed ? `Admin Account — ${displayName}` : undefined
        }
        onMouseEnter={(e) =>
          showTooltip(e, displayName, adminEmail || "College Administrator")
        }
        onMouseLeave={hideTooltip}
        onFocus={(e) =>
          showTooltip(e, displayName, adminEmail || "College Administrator")
        }
        onBlur={hideTooltip}
      >
        <span className="sidebar-user-avatar" aria-hidden="true">
          {initial}
        </span>
        {!isCollapsed && (
          <div className="sidebar-user-meta">
            <strong>{displayName}</strong>
            <span>{adminEmail || "College Administrator"}</span>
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

export default AdminSidebar;
