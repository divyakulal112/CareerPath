import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { STUDENT_NAV_SECTIONS } from "../../config/studentNavigation";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

function Layout({ sections = STUDENT_NAV_SECTIONS }) {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const allItems = sections.flatMap((section) => section.items);
  const currentItem = allItems.find(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`)
  );
  const activePage = currentItem ? currentItem.label : "Dashboard";

  function closeSidebar() {
    setSidebarOpen(false);
  }

  return (
    <div className="app-layout">
      <Sidebar sections={sections} isOpen={sidebarOpen} onClose={closeSidebar} />

      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}

      <main className="main-content">
        <Topbar
          activePage={activePage}
          isMenuOpen={sidebarOpen}
          onMenuToggle={() => setSidebarOpen((prev) => !prev)}
        />
        <Outlet />
      </main>
    </div>
  );
}

export default Layout;
