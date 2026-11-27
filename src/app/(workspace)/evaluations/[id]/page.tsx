import { requirePageIdentity } from "@/lib/auth/page-session";
import { EvaluationScreen } from "@/features/intelligence/evaluations";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("evaluations.read");
  const { id } = await params;
  return <EvaluationScreen identity={identity} id={id} />;
}
