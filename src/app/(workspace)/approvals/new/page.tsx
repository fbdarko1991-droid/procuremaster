import { requirePageIdentity } from "@/lib/auth/page-session";
import { ApprovalStartScreen } from "@/features/approvals/approval-start";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ procurementId?: string }>;
}) {
  const identity = await requirePageIdentity("approvals.manage");
  const { procurementId } = await searchParams;
  return (
    <ApprovalStartScreen identity={identity} procurementId={procurementId} />
  );
}
