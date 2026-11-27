import { requirePageIdentity } from "@/lib/auth/page-session";
import { ProcurementDashboard } from "@/features/procurement/procurement-dashboard";
export default async function DashboardPage() {
  const identity = await requirePageIdentity();
  return <ProcurementDashboard identity={identity} />;
}
