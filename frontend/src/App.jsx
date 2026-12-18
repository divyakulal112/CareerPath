import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./App.css";
import "./styles/editorialSystem.css";

import Layout from "./components/layout/Layout";
import {
  ProtectedRoute,
  PublicOnlyRoute,
  RoleHomeRedirect,
} from "./components/auth/ProtectedRoute";
import { COMING_SOON_PAGES } from "./config/studentNavigation";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import Skills from "./pages/Skills";
import CareerGoals from "./pages/CareerGoals";
import CareerExplorer from "./pages/CareerExplorer";
import PlacementOpportunities from "./pages/PlacementOpportunities";
import TrainingEvents from "./pages/TrainingEvents";
import ApplicationTracker from "./pages/ApplicationTracker";
import Achievements from "./pages/Achievements";
import Notifications from "./pages/Notifications";
import MockInterviews from "./pages/MockInterviews";
import Resume from "./pages/Resume";
import ComingSoon from "./pages/ComingSoon";
import AdminDashboard from "./pages/AdminDashboard";
import AdminLayout from "./components/admin/AdminLayout";
import AdminStudents from "./pages/admin/AdminStudents";
import AdminPlacements from "./pages/admin/AdminPlacements";
import AdminTrainingEvents from "./pages/admin/AdminTrainingEvents";
import AdminAnnouncements from "./pages/admin/AdminAnnouncements";
import AdminReports from "./pages/admin/AdminReports";
import Login from "./pages/Login";
import Signup from "./pages/Signup";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<RoleHomeRedirect />} />

        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={["student"]} />}>
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/skills" element={<Skills />} />
            <Route path="/career-explorer" element={<CareerExplorer />} />
            <Route
              path="/placement-opportunities"
              element={<PlacementOpportunities />}
            />
            <Route path="/training-events" element={<TrainingEvents />} />
            <Route path="/learning-roadmap" element={<CareerGoals />} />
            <Route
              path="/career-goals"
              element={<Navigate to="/learning-roadmap" replace />}
            />
            <Route path="/resume" element={<Resume />} />
            <Route path="/mock-interviews" element={<MockInterviews />} />
            <Route path="/applications" element={<ApplicationTracker />} />
            <Route path="/achievements" element={<Achievements />} />
            <Route path="/notifications" element={<Notifications />} />
            {COMING_SOON_PAGES.map((page) => (
              <Route
                key={page.path}
                path={page.path}
                element={<ComingSoon {...page} />}
              />
            ))}
          </Route>
        </Route>

        <Route element={<ProtectedRoute allowedRoles={["admin"]} />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="students" element={<AdminStudents />} />
            <Route path="placements" element={<AdminPlacements />} />
            <Route path="training-events" element={<AdminTrainingEvents />} />
            <Route path="announcements" element={<AdminAnnouncements />} />
            <Route path="reports" element={<AdminReports />} />
          </Route>
        </Route>

        <Route path="*" element={<RoleHomeRedirect />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
