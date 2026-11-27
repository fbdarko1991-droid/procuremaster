import { requirePageIdentity } from "@/lib/auth/page-session";
import { ContractCreate } from "@/features/operations/operation-create";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ procurementId?: string }>;
}) {
  const identity = await requirePageIdentity("contracts.manage");
  const { procurementId } = await searchParams;
  return <ContractCreate identity={identity} procurementId={procurementId} />;
}
