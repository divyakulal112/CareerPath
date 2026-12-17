import { Briefcase } from "lucide-react";
import AdminEmptyModule from "../../components/admin/AdminEmptyModule";

export default function AdminPlacements() {
  return (
    <AdminEmptyModule
      eyebrow="ADMINISTRATION · PLACEMENTS"
      title="Placement Management"
      description="Monitor institutional placement readiness, application pipelines, interviews, and recorded offers."
      icon={Briefcase}
      plannedScope={[
        "Aggregated student application funnel (Saved, Applied, Interview, Offer)",
        "Cohort readiness breakdown by graduation year and department",
        "Placement drive tracking backed by authenticated admin endpoints",
      ]}
    />
  );
}
