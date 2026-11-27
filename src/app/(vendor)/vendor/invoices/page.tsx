import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { InvoiceList } from "@/features/operations/operation-lists";
export default async function Page() {
  const identity = await requireVendorPageIdentity();
  return (
    <VendorShell identity={identity}>
      <InvoiceList vendorIdentity={identity} />
    </VendorShell>
  );
}
