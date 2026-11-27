import { requirePageIdentity } from "@/lib/auth/page-session";
import { InvoiceScreen } from "@/features/operations/invoice-screen";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const identity = await requirePageIdentity("invoices.read");
  const { id } = await params;
  return <InvoiceScreen identity={identity} id={id} />;
}
