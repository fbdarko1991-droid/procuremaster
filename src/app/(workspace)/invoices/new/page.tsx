import { requirePageIdentity } from "@/lib/auth/page-session";
import { InvoiceCreate } from "@/features/operations/operation-create";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ purchaseOrderId?: string }>;
}) {
  const identity = await requirePageIdentity("invoices.manage");
  const { purchaseOrderId } = await searchParams;
  return (
    <InvoiceCreate identity={identity} purchaseOrderId={purchaseOrderId} />
  );
}
