import { requirePageIdentity } from "@/lib/auth/page-session";
import { RolesScreen } from "@/features/identity/roles-screen";
export default async function RolesPage() {
  const identity = await requirePageIdentity("identity.roles.read");
  return <RolesScreen identity={identity} />;
}
