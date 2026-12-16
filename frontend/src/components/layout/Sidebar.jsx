import { NavLink } from "react-router-dom";
import { STUDENT_NAV_SECTIONS } from "../../config/studentNavigation";
import NavIcon from "./NavIcon";

function Sidebar({ sections = STUDENT_NAV_SECTIONS, isOpen = false, onClose }) {
  return (
    <aside
      id="student-sidebar"
      className={`sidebar ${isOpen ? "sidebar-open" : ""}`.trim()}
      aria-label="Student navigation"
    >
      <div className="sidebar-header">
        <h2 className="logo">
          Career<span>Mind.</span>
        </h2>
        <button
          type="button"
          className="sidebar-close-btn"
          onClick={onClose}
          aria-label="Close navigation menu"
        >
          <NavIcon name="close" size={18} />
        </button>
      </div>

      <nav className="sidebar-nav">
        {sections.map((section) => (
          <div className="nav-section" key={section.title}>
            <p className="menu-label">{section.title}</p>
            {section.items.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onClose}
                className={({ isActive }) =>
                  `nav-item ${isActive ? "active" : ""}`.trim()
                }
              >
                <NavIcon name={item.icon} className="nav-item-icon" />
                <span className="nav-item-label">{item.label}</span>
                {item.comingSoon && (
                  <span className="nav-soon-badge" title="Not available yet">
                    Soon
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <p>YOUR CAREER JOURNEY</p>
        <small>One step at a time. Keep growing!</small>
      </div>
    </aside>
  );
}

export default Sidebar;
