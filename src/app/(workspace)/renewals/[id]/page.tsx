import { requirePageIdentity } from "@/lib/auth/page-session";
import { RenewalScreen } from "@/features/performance/renewal-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("renewals.read");
  return <RenewalScreen identity={identity} id={(await params).id} />;
}
