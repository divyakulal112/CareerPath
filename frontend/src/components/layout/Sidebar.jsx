import { NavLink } from "react-router-dom";

const defaultNavigation = [
  { label: "Dashboard", path: "/dashboard" },
  { label: "My Profile", path: "/profile" },
  { label: "My Skills", path: "/skills" },
  { label: "Career Goals", path: "/career-goals" },
  { label: "My Resume", path: "/resume" },
  { label: "Settings", path: "/settings" },
];

function Sidebar({ navigation = defaultNavigation }) {
  return (
    <aside className="sidebar">
      <h2 className="logo">
        Career<span>Mind.</span>
      </h2>
      <p className="menu-label">WORKSPACE</p>

      {navigation.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
        >
          {item.label}
        </NavLink>
      ))}

      <div className="sidebar-bottom">
        <p>YOUR CAREER JOURNEY</p>
        <small>One step at a time. Keep growing!</small>
      </div>
    </aside>
  );
}

export default Sidebar;
