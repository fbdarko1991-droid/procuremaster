import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { VendorProposalList } from "@/features/proposals/proposal-list";
export default async function Page() {
  const identity = await requireVendorPageIdentity();
  return (
    <VendorShell identity={identity}>
      <VendorProposalList identity={identity} status="DRAFT" />
    </VendorShell>
  );
}
