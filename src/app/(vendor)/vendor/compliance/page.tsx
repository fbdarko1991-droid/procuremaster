import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { VendorShell } from "@/features/vendor/vendor-shell";
import { DocumentsScreen } from "@/features/documents/documents-screen";
export default async function Page() {
  const identity = await requireVendorPageIdentity({ allowOnboarding: true });
  return (
    <VendorShell identity={identity}>
      <DocumentsScreen
        apiPrefix="vendor/documents"
        capabilities={{ upload: true, version: true, download: true }}
        title="Compliance documents"
        description="Upload company compliance documentation. Every version is retained."
      />
    </VendorShell>
  );
}
