import { CalendarDays } from "lucide-react";
import AdminEmptyModule from "../../components/admin/AdminEmptyModule";

export default function AdminTrainingEvents() {
  return (
    <AdminEmptyModule
      eyebrow="ADMINISTRATION · TRAINING"
      title="Training & Event Management"
      description="Organize campus career workshops, pre-placement training sessions, and mock-interview drives."
      icon={CalendarDays}
      plannedScope={[
        "Schedule and manage campus workshops and employer sessions",
        "Track training program cohorts and session attendance",
        "Connect training recommendations with student skill gaps",
      ]}
    />
  );
}
