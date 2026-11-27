import { requirePageIdentity } from "@/lib/auth/page-session";
import { PerformanceVendorScreen } from "@/features/performance/vendor-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("performance.read");
  return <PerformanceVendorScreen identity={identity} id={(await params).id} />;
}
