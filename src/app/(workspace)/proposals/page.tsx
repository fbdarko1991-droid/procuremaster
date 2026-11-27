import { requirePageIdentity } from "@/lib/auth/page-session";
import { ProposalRepository } from "@/features/proposals/proposal-list";
export default async function Page() {
  const identity = await requirePageIdentity("proposals.read");
  return <ProposalRepository identity={identity} />;
}
