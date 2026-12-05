import DashboardClient from "./DashboardClient";
import { AdminScreen } from "@/components/admin/AdminScreen";
import { DASHBOARD_PARAMS } from "@/lib/admin-links";

export default function Page() {
  return (
    <AdminScreen
      preview
      reads={["dashboard", "inquiries", "testimonials", "removal", "people", "services", "galleries", "pages", "push", "security", "nft", "alerts"]}
      stable={DASHBOARD_PARAMS}
    >
      <DashboardClient />
    </AdminScreen>
  );
}
