import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { ADMIN_NAV_ITEMS } from "../../config/adminNavigation";
import { PageTransition } from "../ui";
import Topbar from "../layout/Topbar";
import AdminSidebar from "./AdminSidebar";
import "../../styles/adminPortal.css";

function AdminLayout() {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const currentItem =
    ADMIN_NAV_ITEMS.find((item) =>
      item.end
        ? pathname === item.path
        : pathname === item.path || pathname.startsWith(`${item.path}/`)
    ) || ADMIN_NAV_ITEMS[0];

  function closeSidebar() {
    setSidebarOpen(false);
  }

  function toggleSidebarCollapse() {
    setSidebarCollapsed((prev) => !prev);
  }

  useEffect(() => {
    if (!sidebarOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [sidebarOpen]);

  return (
    <div className="app-layout admin-app-layout">
      <AdminSidebar
        items={ADMIN_NAV_ITEMS}
        isOpen={sidebarOpen}
        isCollapsed={sidebarCollapsed}
        onClose={closeSidebar}
        onToggleCollapse={toggleSidebarCollapse}
      />

      {sidebarOpen && (
        <div
          className="sidebar-backdrop cm-modal-backdrop-anim"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}

      <main className="main-content admin-main-content">
        <Topbar
          activePage={currentItem.label}
          userInitial="A"
          sidebarId="admin-sidebar"
          isMenuOpen={sidebarOpen}
          onMenuToggle={() => setSidebarOpen((prev) => !prev)}
          isSidebarCollapsed={sidebarCollapsed}
          onToggleSidebarCollapse={toggleSidebarCollapse}
        />
        <PageTransition>
          <Outlet />
        </PageTransition>
      </main>
    </div>
  );
}

export default AdminLayout;
