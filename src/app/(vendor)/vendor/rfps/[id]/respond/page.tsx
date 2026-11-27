import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { ProposalWizard } from "@/features/proposals/proposal-wizard";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requireVendorPageIdentity();
  const { id } = await params;
  return (
    <VendorShell identity={identity}>
      <ProposalWizard invitationId={id} identity={identity} />
    </VendorShell>
  );
}
