import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { PoScreen } from "@/features/operations/po-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requireVendorPageIdentity();
  const { id } = await params;
  return (
    <VendorShell identity={identity}>
      <PoScreen id={id} vendorIdentity={identity} />
    </VendorShell>
  );
}
