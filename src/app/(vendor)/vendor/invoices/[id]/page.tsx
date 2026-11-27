import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { InvoiceScreen } from "@/features/operations/invoice-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requireVendorPageIdentity();
  const { id } = await params;
  return (
    <VendorShell identity={identity}>
      <InvoiceScreen id={id} vendorIdentity={identity} />
    </VendorShell>
  );
}
