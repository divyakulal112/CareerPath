import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import NavIcon from "./NavIcon";

function Topbar({
  activePage,
  brandName = "CareerMind",
  userInitial = "S",
  onMenuToggle,
  isMenuOpen = false,
}) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const computedInitial =
    auth?.user?.email?.[0]?.toUpperCase() ||
    (auth?.role === "admin" ? "A" : userInitial);

  const roleLabel =
    auth?.role === "admin"
      ? "College Administrator"
      : auth?.role === "student"
      ? "Student"
      : null;

  async function handleLogout() {
    if (!auth?.signOut) {
      return;
    }

    setLoggingOut(true);
    try {
      await auth.signOut();
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        {onMenuToggle && (
          <button
            type="button"
            className="topbar-menu-btn"
            onClick={onMenuToggle}
            aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMenuOpen}
            aria-controls="student-sidebar"
          >
            <NavIcon name={isMenuOpen ? "close" : "menu"} size={20} />
          </button>
        )}
        <span className="topbar-breadcrumb">
          {brandName} / <strong>{activePage}</strong>
        </span>
      </div>

      <div className="topbar-actions">
        {roleLabel && <span className="topbar-role-badge">{roleLabel}</span>}
        <div
          className="avatar"
          title={auth?.user?.email || "CareerMind User"}
        >
          {computedInitial}
        </div>
        {auth?.user && (
          <button
            type="button"
            className="logout-btn"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            {loggingOut ? "Signing out..." : "Logout"}
          </button>
        )}
      </div>
    </header>
  );
}

export default Topbar;
