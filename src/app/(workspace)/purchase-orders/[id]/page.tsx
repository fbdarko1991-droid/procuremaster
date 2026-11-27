import { requirePageIdentity } from "@/lib/auth/page-session";
import { PoScreen } from "@/features/operations/po-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("purchase_orders.read");
  const { id } = await params;
  return <PoScreen identity={identity} id={id} />;
}
