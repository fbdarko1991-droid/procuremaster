import { describe, expect, it } from "vitest";
import { safeNotificationHref } from "@/features/procurement/validation";
import { notificationQuerySchema } from "@/schemas/notifications";

describe("notification inbox", () => {
  it("validates filters without trusting user-supplied recipient identifiers", () => {
    expect(
      notificationQuerySchema.parse({
        archived: "true",
        search: "  reply ",
        category: "MESSAGES",
      }),
    ).toMatchObject({ archived: true, search: "reply", category: "MESSAGES" });
    expect(
      notificationQuerySchema.safeParse({ recipientId: crypto.randomUUID() })
        .success,
    ).toBe(false);
    expect(
      notificationQuerySchema.safeParse({
        from: "2026-12-01",
        to: "2026-11-01",
      }).success,
    ).toBe(false);
  });

  it("keeps approved record and thread links within the appropriate portal", () => {
    expect(safeNotificationHref("/approvals/example")).toBe(
      "/approvals/example",
    );
    expect(safeNotificationHref("/ai/jobs/example")).toBe("/ai/jobs/example");
    expect(
      safeNotificationHref(
        "/vendor/profile?threadId=example#record-communication",
        true,
      ),
    ).toBe("/vendor/profile?threadId=example#record-communication");
    expect(safeNotificationHref("/vendor/proposals/example")).toBe(
      "/notifications",
    );
    expect(safeNotificationHref("/procurements/example", true)).toBe(
      "/vendor/notifications",
    );
    expect(safeNotificationHref("/vendor/rfps/../dashboard", true)).toBe(
      "/vendor/notifications",
    );
    expect(safeNotificationHref("/contracts/%2fexample")).toBe(
      "/notifications",
    );
  });
});
