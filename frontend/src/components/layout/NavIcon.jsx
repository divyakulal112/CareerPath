import {
  ArrowRight,
  Award,
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  Compass,
  FileText,
  LayoutDashboard,
  Map,
  Menu,
  MessageSquare,
  Settings,
  Target,
  TrendingUp,
  User,
  X,
  Zap,
} from "lucide-react";

const ICON_COMPONENTS = {
  dashboard: LayoutDashboard,
  profile: User,
  skills: Zap,
  explorer: Compass,
  placements: Building2,
  roadmap: Map,
  resume: FileText,
  interview: MessageSquare,
  applications: Briefcase,
  achievements: Award,
  notifications: Bell,
  settings: Settings,
  goal: Target,
  calendar: CalendarDays,
  trend: TrendingUp,
  menu: Menu,
  close: X,
  arrow: ArrowRight,
  check: Check,
};

function NavIcon({ name, size = 17, className = "" }) {
  const IconComponent = ICON_COMPONENTS[name] ?? LayoutDashboard;

  return (
    <IconComponent
      size={size}
      strokeWidth={1.85}
      className={className}
      aria-hidden="true"
      focusable="false"
    />
  );
}

export default NavIcon;
