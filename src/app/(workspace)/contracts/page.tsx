import { requirePageIdentity } from "@/lib/auth/page-session";
import { ContractList } from "@/features/operations/operation-lists";
export default async function Page() {
  const identity = await requirePageIdentity("contracts.read");
  return <ContractList identity={identity} />;
}
