import { FileBarChart2 } from "lucide-react";
import AdminEmptyModule from "../../components/admin/AdminEmptyModule";

export default function AdminReports() {
  return (
    <AdminEmptyModule
      eyebrow="ADMINISTRATION · ANALYTICS"
      title="Reports & Exports"
      description="Generate structured institutional placement summaries and export verified cohort data."
      icon={FileBarChart2}
      plannedScope={[
        "Export student readiness and placement summaries in CSV format",
        "Department and graduation-year placement readiness reports",
        "Audit-safe exports generated through role-verified backend endpoints",
      ]}
    />
  );
}
