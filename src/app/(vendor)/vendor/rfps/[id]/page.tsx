import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { VendorRfpScreen } from "@/features/vendor/vendor-screens";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requireVendorPageIdentity();
  const { id } = await params;
  return (
    <VendorShell identity={identity}>
      <VendorRfpScreen id={id} />
    </VendorShell>
  );
}
