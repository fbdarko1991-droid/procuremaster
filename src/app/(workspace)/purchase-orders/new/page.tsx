import { requirePageIdentity } from "@/lib/auth/page-session";
import { PoCreate } from "@/features/operations/operation-create";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ contractId?: string }>;
}) {
  const identity = await requirePageIdentity("purchase_orders.manage");
  const { contractId } = await searchParams;
  return <PoCreate identity={identity} contractId={contractId} />;
}
