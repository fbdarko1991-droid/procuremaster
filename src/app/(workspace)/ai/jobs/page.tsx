import { requirePageIdentity } from "@/lib/auth/page-session";
import { AiQueue } from "@/features/intelligence/ai-queue";
export default async function Page() {
  const identity = await requirePageIdentity("ai.read");
  return <AiQueue identity={identity} />;
}
