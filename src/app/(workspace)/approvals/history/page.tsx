import { requirePageIdentity } from "@/lib/auth/page-session";
import { ApprovalInbox } from "@/features/approvals/approval-inbox";
export default async function Page() {
  const identity = await requirePageIdentity("approvals.read");
  return <ApprovalInbox identity={identity} history />;
}
