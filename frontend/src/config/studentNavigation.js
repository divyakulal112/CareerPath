/**
 * Student navigation structure.
 * `comingSoon: true` marks modules that are not implemented yet; they render
 * a clearly labelled placeholder page instead of any real functionality.
 */
export const STUDENT_NAV_SECTIONS = [
  {
    title: "Overview",
    items: [{ label: "Dashboard", path: "/dashboard", icon: "dashboard" }],
  },
  {
    title: "My Career Profile",
    items: [
      { label: "My Profile", path: "/profile", icon: "profile" },
      { label: "My Skills", path: "/skills", icon: "skills" },
    ],
  },
  {
    title: "Career Development",
    items: [
      {
        label: "Career Explorer",
        path: "/career-explorer",
        icon: "explorer",
      },
      {
        label: "Placement Opportunities",
        path: "/placement-opportunities",
        icon: "placements",
      },
      {
        label: "Training & Events",
        path: "/training-events",
        icon: "calendar",
      },
      { label: "Learning Roadmap", path: "/learning-roadmap", icon: "roadmap" },
    ],
  },
  {
    title: "Career Tools",
    items: [
      {
        label: "Resume Builder & Analyzer",
        path: "/resume",
        icon: "resume",
      },
      {
        label: "Mock Interviews",
        path: "/mock-interviews",
        icon: "interview",
      },
    ],
  },
  {
    title: "My Activity",
    items: [
      {
        label: "Application Tracker",
        path: "/applications",
        icon: "applications",
      },
      {
        label: "Achievements",
        path: "/achievements",
        icon: "achievements",
      },
      {
        label: "Notifications",
        path: "/notifications",
        icon: "notifications",
      },
    ],
  },
];

/** Placeholder content for modules that are planned but not implemented. */
export const COMING_SOON_PAGES = [];
