import { NavLink } from "react-router-dom";
import {
  Briefcase,
  CalendarDays,
  FileBarChart2,
  LayoutDashboard,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  X,
} from "lucide-react";
import { ADMIN_NAV_ITEMS } from "../../config/adminNavigation";

const ADMIN_ICONS = {
  dashboard: LayoutDashboard,
  students: Users,
  placements: Briefcase,
  training: CalendarDays,
  announcements: Megaphone,
  reports: FileBarChart2,
};

function AdminSidebar({
  items = ADMIN_NAV_ITEMS,
  isOpen = false,
  isCollapsed = false,
  onClose,
  onToggleCollapse,
}) {
  return (
    <aside
      id="admin-sidebar"
      className={`sidebar admin-sidebar ${isOpen ? "sidebar-open" : ""} ${
        isCollapsed ? "is-collapsed" : ""
      }`.trim()}
      aria-label="Administrator navigation"
    >
      <div className="sidebar-header admin-sidebar-header">
        <div className="admin-brand-wrap">
          <h2 className="logo">
            {isCollapsed ? (
              <>
                C<span>M.</span>
              </>
            ) : (
              <>
                Career<span>Mind.</span>
              </>
            )}
          </h2>
          {!isCollapsed && <span className="admin-portal-tag">Admin</span>}
        </div>

        <button
          type="button"
          className="admin-collapse-btn"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? (
            <PanelLeftOpen size={17} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={17} aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          className="sidebar-close-btn"
          onClick={onClose}
          aria-label="Close navigation menu"
        >
          <X size={18} aria-hidden="true" />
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
                onClick={onClose}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `nav-item admin-nav-item ${isActive ? "active" : ""}`.trim()
                }
              >
                <IconComponent
                  size={18}
                  className="nav-item-icon"
                  aria-hidden="true"
                />
                {!isCollapsed && (
                  <span className="nav-item-label">{item.label}</span>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {!isCollapsed && (
        <div className="sidebar-bottom admin-sidebar-footer">
          <p>ADMINISTRATION PORTAL</p>
          <small>Verified college administrator workspace.</small>
        </div>
      )}
    </aside>
  );
}

export default AdminSidebar;
