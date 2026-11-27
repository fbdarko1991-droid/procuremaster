import { requirePageIdentity } from "@/lib/auth/page-session";
import { VendorDetailScreen } from "@/features/vendors/vendors-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("vendors.read");
  const { id } = await params;
  return <VendorDetailScreen id={id} identity={identity} />;
}
