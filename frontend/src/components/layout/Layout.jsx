import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { STUDENT_NAV_SECTIONS } from "../../config/studentNavigation";
import { PageTransition } from "../ui";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

function Layout({ sections = STUDENT_NAV_SECTIONS }) {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const allItems = sections.flatMap((section) => section.items);
  const currentItem = allItems.find(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`)
  );
  const activePage = currentItem ? currentItem.label : "Dashboard";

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
    <div className="app-layout">
      <Sidebar
        sections={sections}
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

      <main className="main-content">
        <Topbar
          activePage={activePage}
          sidebarId="student-sidebar"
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

export default Layout;
