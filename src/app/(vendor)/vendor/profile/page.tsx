import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { VendorProfileScreen } from "@/features/vendor/vendor-screens";
export default async function Page() {
  const identity = await requireVendorPageIdentity({ allowOnboarding: true });
  return (
    <VendorShell identity={identity}>
      <VendorProfileScreen identity={identity} />
    </VendorShell>
  );
}
