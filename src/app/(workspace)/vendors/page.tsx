import { requirePageIdentity } from "@/lib/auth/page-session";
import { VendorsScreen } from "@/features/vendors/vendors-screen";
export default async function Page() {
  const identity = await requirePageIdentity("vendors.read");
  return <VendorsScreen identity={identity} />;
}
