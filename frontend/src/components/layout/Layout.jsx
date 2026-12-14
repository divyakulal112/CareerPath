import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

function Layout({ navigation }) {
  const { pathname } = useLocation();
  const currentItem = navigation.find(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`)
  );
  const activePage = currentItem ? currentItem.label : "Dashboard";

  return (
    <div className="app-layout">
      <Sidebar navigation={navigation} />
      <main className="main-content">
        <Topbar activePage={activePage} />
        <Outlet />
      </main>
    </div>
  );
}

export default Layout;
