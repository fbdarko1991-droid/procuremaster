import { requirePageIdentity } from "@/lib/auth/page-session";
import { PerformanceDashboard } from "@/features/performance/dashboard";
export default async function Page() {
  const identity = await requirePageIdentity("performance.read");
  return <PerformanceDashboard identity={identity} />;
}
