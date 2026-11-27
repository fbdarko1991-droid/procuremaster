import { requirePageIdentity } from "@/lib/auth/page-session";
import { DocumentsScreen } from "@/features/documents/documents-screen";

export default async function DocumentsPage() {
  const identity = await requirePageIdentity("documents.read");
  return <DocumentsScreen identity={identity} />;
}
