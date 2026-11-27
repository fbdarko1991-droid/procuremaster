import { z } from "zod";
import { decimalSchema, paginationSchema } from "@/schemas/procurement";
import { documentUploadSchema } from "@/schemas/documents";
const id = z.uuid(),
  revision = z.number().int().positive(),
  text = (max = 10000) => z.string().trim().max(max),
  amount = decimalSchema.refine(
    (v) => /[1-9]/.test(v),
    "Enter a positive amount.",
  ),
  date = z.iso.date(),
  currency = z.string().regex(/^[A-Z]{3}$/);
export const contractStatusSchema = z.enum([
  "DRAFT",
  "PENDING_SIGNATURE",
  "ACTIVE",
  "EXPIRING_SOON",
  "EXPIRED",
  "TERMINATED",
]);
export const poStatusSchema = z.enum([
  "DRAFT",
  "ISSUED",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);
export const invoiceStatusSchema = z.enum([
  "RECEIVED",
  "UNDER_REVIEW",
  "APPROVED",
  "REJECTED",
  "PAID",
]);
export const operationListSchema = paginationSchema
  .extend({ search: text(200).default("") })
  .strict();
export const contractListSchema = operationListSchema.extend({
  status: contractStatusSchema.optional(),
  vendorId: id.optional(),
  departmentId: id.optional(),
  expiresBefore: date.optional(),
  sort: z.enum(["created", "value", "endDate"]).default("created"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});
export const contractCreateSchema = z
  .strictObject({
    procurementId: id,
    title: text(255).min(1),
    description: text(100000).optional(),
    notes: text().optional(),
    value: amount,
    currencyCode: currency,
    startDate: date,
    endDate: date,
    idempotencyKey: id,
  })
  .refine(
    (v) => v.startDate < v.endDate,
    "Contract end must follow its start.",
  );
export const contractSaveSchema = z
  .strictObject({
    expectedRevision: revision,
    title: text(255).min(1).optional(),
    description: text(100000).optional(),
    notes: text().optional(),
    value: amount.optional(),
    currencyCode: currency.optional(),
    startDate: date.optional(),
    endDate: date.optional(),
  })
  .refine(
    (v) => !v.startDate || !v.endDate || v.startDate < v.endDate,
    "Contract end must follow its start.",
  );
export const contractTransitionSchema = z
  .strictObject({
    expectedRevision: revision,
    action: z.enum(["pending_signature", "activate", "terminate"]),
    reason: text().optional(),
    signedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(
    (v) => v.action !== "terminate" || !!v.reason?.trim(),
    "A termination reason is required.",
  );
export const contractAmendSchema = z.strictObject({
  expectedRevision: revision,
  reason: text().min(1),
  summary: text().min(1),
  value: amount.optional(),
  startDate: date.optional(),
  endDate: date.optional(),
  effectiveDate: date,
  idempotencyKey: id,
});
export const contractRenewSchema = z.strictObject({
  expectedRevision: revision,
  renewedEndDate: date,
  reason: text().min(1),
  idempotencyKey: id,
});
export const poListSchema = operationListSchema
  .extend({
    status: poStatusSchema.optional(),
    contractId: id.optional(),
    vendorId: id.optional(),
    from: date.optional(),
    to: date.optional(),
    sort: z.enum(["issueDate", "value", "deliveryDate"]).default("issueDate"),
    direction: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (v) => !v.from || !v.to || v.from <= v.to,
    "Start date must precede end date.",
  );
const poFields = {
  title: text(255).min(1),
  description: text(100000).optional(),
  notes: text().optional(),
  value: amount,
  expectedDeliveryDate: date.optional(),
};
export const poCreateSchema = z.strictObject({
  ...poFields,
  contractId: id,
  currencyCode: currency,
  idempotencyKey: id,
});
export const poSaveSchema = z.strictObject({
  expectedRevision: revision,
  ...z.object(poFields).partial().shape,
});
export const poIssueSchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: id,
});
export const poAmendSchema = poSaveSchema.extend({
  reason: text().min(1),
  idempotencyKey: id,
});
export const poTransitionSchema = z
  .strictObject({
    expectedRevision: revision,
    action: z.enum(["start", "complete", "cancel", "close"]),
    reason: text().optional(),
  })
  .refine(
    (v) => v.action !== "cancel" || !!v.reason?.trim(),
    "A cancellation reason is required.",
  );
export const poAcknowledgeSchema = z.strictObject({
  expectedVersion: revision,
  notes: text().optional(),
  idempotencyKey: id,
});
export const invoiceListSchema = operationListSchema.extend({
  status: invoiceStatusSchema.optional(),
  contractId: id.optional(),
  purchaseOrderId: id.optional(),
  vendorId: id.optional(),
  sort: z.enum(["date", "value", "status"]).default("date"),
  direction: z.enum(["asc", "desc"]).default("desc"),
});
export const invoiceCreateSchema = z
  .strictObject({
    purchaseOrderId: id,
    invoiceNumber: text(255).min(1),
    value: amount,
    invoiceDate: date,
    dueDate: date.optional(),
    description: text(100000).optional(),
    notes: text().optional(),
    idempotencyKey: id,
  })
  .refine(
    (v) => !v.dueDate || v.dueDate >= v.invoiceDate,
    "Due date must not precede invoice date.",
  );
export const invoiceSaveSchema = z.strictObject({
  expectedRevision: revision,
  description: text(100000).optional(),
  notes: text().optional(),
  dueDate: date.optional(),
});
export const invoiceStatusChangeSchema = z
  .strictObject({
    expectedRevision: revision,
    status: invoiceStatusSchema,
    reason: text().optional(),
  })
  .refine(
    (v) => v.status !== "REJECTED" || !!v.reason?.trim(),
    "A tracking rejection reason is required.",
  );
export const operationsDocumentTypeSchema = z.enum([
  "CONTRACT_DOCUMENT",
  "SIGNED_CONTRACT",
  "AMENDMENT_DOCUMENT",
  "PO_DOCUMENT",
  "PO_ATTACHMENT",
  "INVOICE_DOCUMENT",
]);
export const operationsUploadSchema = documentUploadSchema
  .pick({
    fileName: true,
    mimeType: true,
    fileSizeBytes: true,
    documentId: true,
  })
  .extend({ documentType: operationsDocumentTypeSchema.optional() });
