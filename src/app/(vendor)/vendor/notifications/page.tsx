import { requireVendorPageIdentity } from "@/lib/auth/vendor-page-session";
import { NotificationsScreen } from "@/features/procurement/notifications-screen";
import { VendorShell } from "@/features/vendor/vendor-shell";

export default async function VendorNotificationsPage() {
  const identity = await requireVendorPageIdentity({ allowOnboarding: true });
  return (
    <VendorShell identity={identity}>
      <NotificationsScreen actorId={identity.contact.id} vendor />
    </VendorShell>
  );
}
