
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "./App.css";

import Layout from "./components/layout/Layout";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import Skills from "./pages/Skills";
import CareerGoals from "./pages/CareerGoals";
import Resume from "./pages/Resume";
import Settings from "./pages/Settings";
import Login from "./pages/Login";
import Signup from "./pages/Signup";

const navigation = [
  { label: "Dashboard", path: "/dashboard" },
  { label: "My Profile", path: "/profile" },
  { label: "My Skills", path: "/skills" },
  { label: "Career Goals", path: "/career-goals" },
  { label: "My Resume", path: "/resume" },
  { label: "Settings", path: "/settings" },
];

const stats = [
  { title: "Skills Added", value: "0", description: "Start adding your skills" },
  { title: "Career Goals", value: "0", description: "Define your future goals" },
  { title: "Resume Status", value: "Pending", description: "Upload your resume" },
];

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />

        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />

        <Route element={<Layout navigation={navigation} />}>
          <Route path="/dashboard" element={<Dashboard stats={stats} />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/career-goals" element={<CareerGoals />} />
          <Route path="/resume" element={<Resume />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
