/**
 * College Administrator Portal navigation configuration.
 * All routes are protected by <ProtectedRoute allowedRoles={["admin"]} />.
 */
export const ADMIN_NAV_ITEMS = [
  {
    id: "dashboard",
    label: "Admin Dashboard",
    path: "/admin",
    icon: "dashboard",
    end: true,
    description:
      "Central overview for verified college administrators to access institutional modules.",
  },
  {
    id: "students",
    label: "Student Management",
    path: "/admin/students",
    icon: "students",
    description:
      "Search and monitor student profiles, skill readiness, and career roadmap progress.",
  },
  {
    id: "placements",
    label: "Placement Management",
    path: "/admin/placements",
    icon: "placements",
    description:
      "Track placement drives, student application funnels, interviews, and offers.",
  },
  {
    id: "training-events",
    label: "Training & Event Management",
    path: "/admin/training-events",
    icon: "training",
    description:
      "Coordinate workshops, mock-interview drives, and pre-placement training schedules.",
  },
  {
    id: "announcements",
    label: "Announcements & Notifications",
    path: "/admin/announcements",
    icon: "announcements",
    description:
      "Publish campus placement notices, deadline alerts, and cohort announcements.",
  },
  {
    id: "reports",
    label: "Reports & Exports",
    path: "/admin/reports",
    icon: "reports",
    description:
      "Generate placement readiness summaries and export structured institutional reports.",
  },
];
