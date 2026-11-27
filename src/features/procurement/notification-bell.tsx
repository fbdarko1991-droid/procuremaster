"use client";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/features/identity/ui";

export function useNotificationCount(
  actorId: string,
  vendor = false,
  enabled = true,
) {
  return useQuery({
    queryKey: [
      vendor ? "vendor-notifications" : "notifications",
      actorId,
      "count",
    ],
    queryFn: () =>
      api<{ unread: number }>(
        vendor ? "vendor/notifications/count" : "notifications/count",
      ),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function NotificationBell({
  actorId,
  vendor = false,
}: {
  actorId: string;
  vendor?: boolean;
}) {
  const result = useNotificationCount(actorId, vendor);
  const unread = result.data?.data.unread ?? 0;
  return (
    <Link
      href={vendor ? "/vendor/notifications" : "/notifications"}
      aria-label={
        unread ? "Notifications, " + unread + " unread" : "Notifications"
      }
      className="relative rounded-lg border p-3"
    >
      <Bell className="size-4" aria-hidden="true" />
      {unread ? (
        <span
          className="absolute -right-2 -top-2 rounded-full bg-primary px-2 text-xs font-semibold"
          aria-hidden="true"
        >
          {unread > 99 ? "99+" : unread}
        </span>
      ) : null}
    </Link>
  );
}
