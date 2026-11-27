import "server-only";
import { z } from "zod";
import { successResponse } from "@/lib/api-response";
import { apiHandler } from "@/lib/auth/api-handler";
import { requireSession } from "@/lib/auth/session";
import { requireVendorSession } from "@/lib/auth/vendor-session";
import { VendorRepository } from "@/repositories/vendor-repository";
import {
  inboxNotificationSchema,
  notificationQuerySchema,
} from "@/schemas/notifications";

type Portal = "workspace" | "vendor";

async function invoke(
  portal: Portal,
  operation: string,
  payload: Record<string, unknown> = {},
) {
  const { client } =
    portal === "vendor"
      ? await requireVendorSession({ allowOnboarding: true })
      : await requireSession("notifications.read");
  return new VendorRepository(client).rpc("notification_dispatch", {
    p_operation: operation,
    p_payload: payload,
  });
}

export function notificationList(portal: Portal) {
  return apiHandler(async (request) => {
    const query = notificationQuerySchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const result = z
      .object({
        items: z.array(inboxNotificationSchema),
        total: z.number().int().nonnegative(),
      })
      .parse(await invoke(portal, "list", query));
    return successResponse(result.items, {
      page: query.page,
      pageSize: query.pageSize,
      totalRecords: result.total,
      totalPages: Math.ceil(result.total / query.pageSize),
    });
  });
}

export function notificationCount(portal: Portal) {
  return apiHandler(async () =>
    z
      .object({ unread: z.number().int().nonnegative() })
      .parse(await invoke(portal, "count")),
  );
}

export function notificationsReadAll(portal: Portal) {
  return apiHandler(async () => await invoke(portal, "readAll"), {
    mutation: true,
  });
}

export function notificationAction(
  portal: Portal,
  operation: "read" | "archive",
) {
  return (request: Request, context: { params: Promise<{ id: string }> }) =>
    apiHandler(
      async () =>
        await invoke(portal, operation, {
          id: z.uuid().parse((await context.params).id),
        }),
      { mutation: true },
    )(request);
}
