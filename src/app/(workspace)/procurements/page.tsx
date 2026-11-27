import { redirect } from "next/navigation";
import { requirePageIdentity } from "@/lib/auth/page-session";
import { RequestsScreen } from "@/features/procurement/requests-screen";
export default async function ProcurementsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const identity = await requirePageIdentity();
  if (
    !identity.permissions.some((p) =>
      ["procurements.read_own", "procurements.read_all"].includes(p),
    )
  )
    redirect("/access-denied");
  const { status } = await searchParams;
  return <RequestsScreen identity={identity} initialStatus={status} />;
}
