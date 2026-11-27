import { redirect } from "next/navigation";
import { requirePageIdentity } from "@/lib/auth/page-session";
import { RequestDetail } from "@/features/procurement/request-detail";
export default async function RequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity();
  if (
    !identity.permissions.some((p) =>
      ["procurements.read_own", "procurements.read_all"].includes(p),
    )
  )
    redirect("/access-denied");
  const { id } = await params;
  return <RequestDetail identity={identity} id={id} />;
}
