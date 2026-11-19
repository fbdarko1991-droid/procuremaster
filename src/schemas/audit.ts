import { z } from "zod";

export const auditEventSchema = z
  .strictObject({
    organization_id: z.uuid(),
    event_category: z.enum([
      "AUTHENTICATION",
      "AUTHORIZATION",
      "PROCUREMENT",
      "VENDOR",
      "PROPOSAL",
      "AI",
      "WORKFLOW",
      "CONTRACT",
      "OPERATIONS",
      "SYSTEM",
    ]),
    event_type: z.string().trim().min(1).max(255),
    entity_type: z.enum([
      "USER",
      "VENDOR",
      "PROCUREMENT_REQUEST",
      "RFP",
      "PROPOSAL",
      "APPROVAL",
      "CONTRACT",
      "PURCHASE_ORDER",
      "INVOICE",
      "RENEWAL",
      "AI_JOB",
      "DOCUMENT",
    ]),
    entity_id: z.uuid(),
    actor_user_id: z.uuid().optional(),
    actor_vendor_contact_id: z.uuid().optional(),
    action_description: z.string().trim().min(1),
    old_value: z.json().nullable().default(null),
    new_value: z.json().nullable().default(null),
    event_timestamp: z.iso.datetime().default(() => new Date().toISOString()),
  })
  .refine(
    (event) =>
      Boolean(event.actor_user_id) !== Boolean(event.actor_vendor_contact_id),
    {
      message: "Exactly one actor is required for a user audit event.",
    },
  );

export type AuditRecord = z.output<typeof auditEventSchema>;
