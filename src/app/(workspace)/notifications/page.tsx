import { requirePageIdentity } from "@/lib/auth/page-session";
import { NotificationsScreen } from "@/features/procurement/notifications-screen";
export default async function NotificationsPage() {
  const identity = await requirePageIdentity("notifications.read");
  return <NotificationsScreen actorId={identity.user.id} />;
}
