import AlertsClient from "./AlertsClient";
import { AdminScreen } from "@/components/admin/AdminScreen";
import { ALERT_PARAMS } from "@/lib/admin-links";

export default function Page() {
  return (
    <AdminScreen reads={["alerts"]} stable={ALERT_PARAMS}>
      <AlertsClient />
    </AdminScreen>
  );
}
