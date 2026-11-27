import { requirePageIdentity } from "@/lib/auth/page-session";
import { OperationsDashboardScreen } from "@/features/operations/operation-lists";
export default async function Page() {
  const identity = await requirePageIdentity("operations.read");
  return <OperationsDashboardScreen identity={identity} />;
}
