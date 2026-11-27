import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { VendorDashboardScreen } from "@/features/vendor/vendor-screens";
export default async function Page() {
  const identity = await requireVendorPageIdentity({ allowOnboarding: false });
  return (
    <VendorShell identity={identity}>
      <VendorDashboardScreen />
    </VendorShell>
  );
}
