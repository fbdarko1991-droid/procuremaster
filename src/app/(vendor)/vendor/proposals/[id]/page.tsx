import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { ProposalDetailScreen } from "@/features/proposals/proposal-detail";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requireVendorPageIdentity();
  const { id } = await params;
  return (
    <VendorShell identity={identity}>
      <ProposalDetailScreen id={id} kind="vendor" vendorIdentity={identity} />
    </VendorShell>
  );
}
