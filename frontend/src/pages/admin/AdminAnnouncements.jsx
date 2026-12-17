import { Megaphone } from "lucide-react";
import AdminEmptyModule from "../../components/admin/AdminEmptyModule";

export default function AdminAnnouncements() {
  return (
    <AdminEmptyModule
      eyebrow="ADMINISTRATION · COMMUNICATIONS"
      title="Announcements & Notifications"
      description="Broadcast official campus placement notices, drive deadlines, and cohort reminders to students."
      icon={Megaphone}
      plannedScope={[
        "Publish targeted campus announcements to student cohorts",
        "Deliver verified notices into the student Notifications center",
        "Review announcement history and delivery status",
      ]}
    />
  );
}
