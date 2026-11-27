import { requirePageIdentity } from "@/lib/auth/page-session";
import { RequestWizard } from "@/features/procurement/request-wizard";
export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string }>;
}) {
  const identity = await requirePageIdentity("procurements.create");
  const { draft } = await searchParams;
  return <RequestWizard identity={identity} draftId={draft} />;
}
