import { requirePageIdentity } from "@/lib/auth/page-session";
import { PerformanceReviewScreen } from "@/features/performance/reviews";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("performance.read");
  return <PerformanceReviewScreen identity={identity} id={(await params).id} />;
}
