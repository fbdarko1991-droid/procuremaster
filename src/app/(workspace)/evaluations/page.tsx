import { requirePageIdentity } from "@/lib/auth/page-session";
import { EvaluationList } from "@/features/intelligence/evaluations";
export default async function Page() {
  const identity = await requirePageIdentity("evaluations.read");
  return <EvaluationList identity={identity} />;
}
