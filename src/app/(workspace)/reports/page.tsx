import { requirePageIdentity } from "@/lib/auth/page-session";
import { ReportsHome } from "@/features/reporting/reports-home";

export default async function ReportsPage() {
  const { user } = await requirePageIdentity("reports.read");
  return <ReportsHome userId={user.id} />;
}
