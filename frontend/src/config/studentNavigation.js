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
        comingSoon: true,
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
        comingSoon: true,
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
        comingSoon: true,
      },
      {
        label: "Achievements",
        path: "/achievements",
        icon: "achievements",
        comingSoon: true,
      },
      {
        label: "Notifications",
        path: "/notifications",
        icon: "notifications",
        comingSoon: true,
      },
    ],
  },
  {
    title: "Preferences",
    items: [{ label: "Settings", path: "/settings", icon: "settings" }],
  },
];

/** Placeholder content for modules that are planned but not implemented. */
export const COMING_SOON_PAGES = [
  {
    path: "/career-explorer",
    title: "Career Explorer",
    eyebrow: "CAREER DEVELOPMENT",
    icon: "explorer",
    description:
      "Explore career paths, typical responsibilities, and the skills each role requires.",
    capabilities: [
      "Browse career paths by industry and role",
      "Compare required skills with your current profile",
      "Save roles you want to pursue",
    ],
  },
  {
    path: "/mock-interviews",
    title: "Mock Interviews",
    eyebrow: "CAREER TOOLS",
    icon: "interview",
    description:
      "Practise interviews for your target role and review structured feedback.",
    capabilities: [
      "Role-specific practice questions",
      "Session history and preparation notes",
      "Interview scheduling reminders",
    ],
  },
  {
    path: "/applications",
    title: "Application Tracker",
    eyebrow: "MY ACTIVITY",
    icon: "applications",
    description:
      "Keep track of every job and internship application in one place.",
    capabilities: [
      "Log applications with company, role, and status",
      "Track interview stages and follow-ups",
      "See recent activity on your dashboard",
    ],
  },
  {
    path: "/achievements",
    title: "Achievements",
    eyebrow: "MY ACTIVITY",
    icon: "achievements",
    description:
      "Celebrate milestones such as completed courses, certifications, and roadmap goals.",
    capabilities: [
      "Milestone badges for completed roadmap tasks",
      "Certifications and course records",
      "Achievement highlights on your dashboard",
    ],
  },
  {
    path: "/notifications",
    title: "Notifications",
    eyebrow: "MY ACTIVITY",
    icon: "notifications",
    description:
      "Receive updates about deadlines, interviews, and learning reminders.",
    capabilities: [
      "Goal deadline and learning reminders",
      "Interview and application updates",
      "Notification preferences",
    ],
  },
];
