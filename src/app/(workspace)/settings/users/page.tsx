import { requirePageIdentity } from "@/lib/auth/page-session";
import { UsersScreen } from "@/features/identity/users-screen";
export default async function UsersPage() {
  const identity = await requirePageIdentity("identity.users.read");
  return <UsersScreen identity={identity} />;
}
