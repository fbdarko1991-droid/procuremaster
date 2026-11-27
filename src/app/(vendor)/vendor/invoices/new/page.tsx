import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { InvoiceCreate } from "@/features/operations/operation-create";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ purchaseOrderId?: string }>;
}) {
  const identity = await requireVendorPageIdentity();
  const { purchaseOrderId } = await searchParams;
  return (
    <VendorShell identity={identity}>
      <InvoiceCreate
        purchaseOrderId={purchaseOrderId}
        vendorIdentity={identity}
      />
    </VendorShell>
  );
}
