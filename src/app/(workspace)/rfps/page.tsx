import { requirePageIdentity } from "@/lib/auth/page-session";
import { RfpsScreen } from "@/features/rfps/rfps-screen";
export default async function RfpsPage() {
  const identity = await requirePageIdentity("rfps.read");
  return <RfpsScreen identity={identity} />;
}
