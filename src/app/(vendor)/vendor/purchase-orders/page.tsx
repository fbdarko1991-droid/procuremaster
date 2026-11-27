import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { PoList } from "@/features/operations/operation-lists";
export default async function Page() {
  const identity = await requireVendorPageIdentity();
  return (
    <VendorShell identity={identity}>
      <PoList vendorIdentity={identity} />
    </VendorShell>
  );
}
