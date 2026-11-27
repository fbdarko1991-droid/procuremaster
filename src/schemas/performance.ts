import { z } from "zod";
import { paginationSchema } from "@/schemas/procurement";
const id = z.uuid(),
  revision = z.number().int().positive(),
  text = (max = 10000) => z.string().trim().max(max),
  date = z.iso.date();
export const renewalStatusSchema = z.enum([
  "UPCOMING",
  "IN_REVIEW",
  "REVIEW_LATER",
  "RENEWED",
  "NOT_RENEWED",
  "EXPIRED",
]);
export const performanceListSchema = paginationSchema
  .extend({
    search: text(200).default(""),
    departmentId: id.optional(),
    contractId: id.optional(),
    sort: z.enum(["score", "vendor"]).default("score"),
    direction: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();
export const performanceReviewCreateSchema = z
  .strictObject({
    contractId: id,
    periodStart: date,
    periodEnd: date,
    summary: text().optional(),
    idempotencyKey: id,
  })
  .refine(
    (v) => v.periodStart <= v.periodEnd,
    "Review period end must not precede its start.",
  );
export const performanceReviewSaveSchema = z.strictObject({
  expectedRevision: revision,
  summary: text(),
});
export const performanceReviewCompleteSchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: id,
});
export const performanceDeliverySchema = z.strictObject({
  purchaseOrderId: id,
  actualDeliveryDate: date,
  reason: text().min(1),
  idempotencyKey: id,
});
export const performanceComplianceSchema = z
  .strictObject({
    contractId: id,
    id: id.optional(),
    expectedRevision: revision.optional(),
    name: text(255).min(1),
    documentId: id.optional(),
    versionId: id.optional(),
    validFrom: date.optional(),
    expiresAt: date.optional(),
    verified: z.boolean(),
    reason: text().min(1),
    idempotencyKey: id,
  })
  .refine(
    (v) => !!v.documentId === !!v.versionId,
    "Choose a document and its exact version.",
  )
  .refine(
    (v) => !v.verified || !!v.versionId,
    "Verified compliance requires actual document evidence.",
  )
  .refine(
    (v) => !v.validFrom || !v.expiresAt || v.validFrom <= v.expiresAt,
    "Validity must begin before expiry.",
  )
  .refine(
    (v) => !v.id || !!v.expectedRevision,
    "Supply the current requirement revision.",
  );
export const renewalListSchema = paginationSchema
  .extend({
    search: text(200).default(""),
    status: renewalStatusSchema.optional(),
    vendorId: id.optional(),
    departmentId: id.optional(),
    before: date.optional(),
  })
  .strict();
export const renewalStartSchema = z.strictObject({
  contractId: id,
  idempotencyKey: id,
});
export const renewalContributionSchema = z.strictObject({
  expectedRevision: revision,
  recommendation: z.enum([
    "RENEW",
    "RENEW_WITH_CONDITIONS",
    "DO_NOT_RENEW",
    "REVIEW_LATER",
  ]),
  notes: text().min(1),
});
export const renewalDecisionSchema = z
  .strictObject({
    expectedRevision: revision,
    decision: z.enum(["RENEW", "DO_NOT_RENEW", "REVIEW_LATER"]),
    comments: text().min(1),
    renewedEndDate: date.optional(),
    reviewLaterOn: date.optional(),
    idempotencyKey: id,
  })
  .refine(
    (v) => v.decision !== "RENEW" || !!v.renewedEndDate,
    "Enter the extended contract end date.",
  )
  .refine(
    (v) => v.decision !== "REVIEW_LATER" || !!v.reviewLaterOn,
    "Schedule the next review date.",
  )
  .refine(
    (v) => v.decision === "RENEW" || v.renewedEndDate === undefined,
    "Only a renewal may extend contract dates.",
  );
export const renewalAiSchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: id,
});
