import { requirePageIdentity } from "@/lib/auth/page-session";
import { PoList } from "@/features/operations/operation-lists";
export default async function Page() {
  const identity = await requirePageIdentity("purchase_orders.read");
  return <PoList identity={identity} />;
}
