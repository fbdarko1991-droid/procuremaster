import { requirePageIdentity } from "@/lib/auth/page-session";
import { ContractScreen } from "@/features/operations/contract-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("contracts.read");
  const { id } = await params;
  return <ContractScreen identity={identity} id={id} />;
}
