import { requirePageIdentity } from "@/lib/auth/page-session";
import { ProposalDetailScreen } from "@/features/proposals/proposal-detail";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("proposals.read");
  const { id } = await params;
  return <ProposalDetailScreen id={id} kind="manager" identity={identity} />;
}
