import { z } from "zod";
import { documentMimeSchema, documentUploadSchema } from "@/schemas/documents";

const id = z.uuid();
const body = z.string().trim().min(1).max(10000);
const revision = z.number().int().positive();

export const communicationEntitySchema = z.enum([
  "PROCUREMENT_REQUEST",
  "RFP",
  "PROPOSAL",
  "CONTRACT",
  "PURCHASE_ORDER",
  "INVOICE",
  "RENEWAL",
  "VENDOR",
  "APPROVAL",
]);
export const communicationCreateThreadSchema = z.strictObject({
  title: z.string().trim().min(1).max(255),
  vendorVisible: z.boolean(),
  recipientIds: z.array(id).max(50).optional(),
  body,
  idempotencyKey: id,
});
export const communicationSendSchema = z.strictObject({
  body,
  idempotencyKey: id,
});
export const communicationEditSchema = z.strictObject({
  body,
  expectedRevision: revision,
});
export const communicationReadSchema = z.strictObject({
  messageIds: z.array(id).min(1).max(100),
});
export const communicationListSchema = z.strictObject({
  before: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});
export const threadAttachmentUploadSchema = documentUploadSchema
  .pick({
    fileName: true,
    mimeType: true,
    fileSizeBytes: true,
  })
  .extend({
    mimeType: documentMimeSchema.exclude(["image/png", "image/jpeg"]),
  });
const thread = z.object({
  id,
  title: z.string(),
  vendorVisible: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const message = z.object({
  id,
  body: z.string(),
  senderName: z.string(),
  senderType: z.enum(["INTERNAL_USER", "VENDOR_CONTACT", "SYSTEM"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  isMine: z.boolean(),
  readAt: z.string().nullable(),
  recipientReadAt: z.string().nullable(),
  revision,
  attachments: z.array(z.object({ id, fileName: z.string() })),
});
const event = z.object({
  id,
  type: z.string(),
  title: z.string(),
  description: z.string(),
  actorName: z.string(),
  createdAt: z.string(),
});
const page = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().nullable().optional(),
});
export const communicationResults = {
  "threads.list": z.object({
    items: z.array(thread),
    canCreateInternal: z.boolean(),
    canCreateVendor: z.boolean(),
    eligibleRecipients: z.array(z.object({ id, name: z.string() })),
  }),
  "threads.create": z.object({ id, messageId: id }),
  "messages.list": page.extend({
    items: z.array(message),
    canReply: z.boolean(),
  }),
  "messages.send": z.object({ id }),
  "messages.edit": z.object({ id }),
  "messages.read": z.object({ ok: z.literal(true) }),
  "activity.list": page.extend({ items: z.array(event) }),
};
export type CommunicationEntity = z.infer<typeof communicationEntitySchema>;

export const globalActivityResultSchema = page.extend({
  items: z.array(event.extend({ href: z.string().startsWith("/") })),
});
