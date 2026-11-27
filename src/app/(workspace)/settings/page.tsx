import { redirect } from "next/navigation";
import { requirePageIdentity } from "@/lib/auth/page-session";
export default async function Settings() {
  const identity = await requirePageIdentity();
  redirect(
    identity.permissions.includes("identity.users.read")
      ? "/settings/users"
      : identity.permissions.includes("identity.roles.read")
        ? "/settings/roles"
        : "/access-denied",
  );
}
