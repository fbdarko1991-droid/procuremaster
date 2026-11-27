import { requirePageIdentity } from "@/lib/auth/page-session";
import { EvaluationStart } from "@/features/intelligence/evaluations";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ procurementId?: string }>;
}) {
  const identity = await requirePageIdentity("evaluations.manage");
  const { procurementId } = await searchParams;
  return <EvaluationStart identity={identity} procurementId={procurementId} />;
}
