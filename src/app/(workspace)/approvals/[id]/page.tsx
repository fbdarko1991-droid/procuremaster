import { requirePageIdentity } from "@/lib/auth/page-session";
import { ApprovalDetailScreen } from "@/features/approvals/approval-detail";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("approvals.read");
  const { id } = await params;
  return <ApprovalDetailScreen identity={identity} id={id} />;
}
