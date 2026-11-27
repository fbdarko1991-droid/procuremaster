import { requirePageIdentity } from "@/lib/auth/page-session";
import { AiJobScreen } from "@/features/intelligence/ai-job-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("ai.read");
  const { id } = await params;
  return <AiJobScreen identity={identity} id={id} />;
}
