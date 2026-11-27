import { z } from "zod";
import { paginationSchema } from "@/schemas/procurement";

export const notificationCategories = [
  "PROCUREMENT",
  "VENDOR_ACTIVITIES",
  "APPROVALS",
  "CONTRACTS",
  "RENEWALS",
  "PURCHASE_ORDERS",
  "INVOICES",
  "PERFORMANCE",
  "AI_INSIGHTS",
  "MESSAGES",
] as const;

export const notificationQuerySchema = paginationSchema
  .extend({
    archived: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    state: z.enum(["all", "unread", "read"]).default("all"),
    search: z.string().trim().max(200).optional(),
    category: z.enum(notificationCategories).optional(),
    eventType: z
      .string()
      .regex(/^[A-Z][A-Z_]{1,79}$/)
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ["to"],
    message: "The end date must be on or after the start date.",
  });

export const inboxNotificationSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  message: z.string(),
  href: z.string(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  eventType: z.string(),
  category: z.enum(notificationCategories),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
});
export type InboxNotification = z.infer<typeof inboxNotificationSchema>;
