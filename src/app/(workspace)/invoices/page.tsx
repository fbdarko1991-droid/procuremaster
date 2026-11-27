import { requirePageIdentity } from "@/lib/auth/page-session";
import { InvoiceList } from "@/features/operations/operation-lists";
export default async function Page() {
  const identity = await requirePageIdentity("invoices.read");
  return <InvoiceList identity={identity} />;
}
