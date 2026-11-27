import { z } from "zod";
import { decimalSchema, paginationSchema } from "@/schemas/procurement";
const id = z.uuid(),
  revision = z.number().int().positive(),
  text = (max = 10000) => z.string().trim().max(max);
export const approvalStatusSchema = z.enum([
  "IN_PROGRESS",
  "APPROVED",
  "REJECTED",
  "CANCELLED",
]);
export const approvalListSchema = paginationSchema
  .extend({
    search: text(200).default(""),
    status: approvalStatusSchema.optional(),
    scope: z.enum(["all", "assigned", "history"]).default("assigned"),
  })
  .strict();
export const approvalContextSchema = z.strictObject({ procurementId: id });
export const approvalStartSchema = z
  .strictObject({
    procurementId: id,
    reportId: id.optional(),
    priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
    proposalIds: z.array(id).min(1).max(100),
    recommendedProposalId: id,
    businessJustification: text().min(1),
    comparisonSummary: text(100000).min(1),
    budgetAmount: decimalSchema.refine(
      (v) => /[1-9]/.test(v),
      "Enter a positive amount.",
    ),
    currencyCode: z.string().regex(/^[A-Z]{3}$/),
    departmentHeadId: id,
    financeApproverId: id,
    idempotencyKey: id,
  })
  .refine(
    (v) => new Set(v.proposalIds).size === v.proposalIds.length,
    "Shortlist entries must be unique.",
  )
  .refine(
    (v) => v.proposalIds.includes(v.recommendedProposalId),
    "The recommended proposal must be shortlisted.",
  );
export const approvalDecisionSchema = z
  .strictObject({
    taskId: id,
    expectedRevision: revision,
    idempotencyKey: id,
    decision: z.enum(["APPROVED", "REJECTED"]),
    comments: text().optional(),
    requestReevaluation: z.boolean().default(false),
  })
  .refine(
    (v) => v.decision !== "REJECTED" || !!v.comments?.trim(),
    "A rejection reason is required.",
  )
  .refine(
    (v) => !v.requestReevaluation || v.decision === "REJECTED",
    "Re-evaluation must return the recommendation for correction.",
  );
export const approvalSelectSchema = z.strictObject({
  expectedRevision: revision,
  proposalId: id,
  comment: text().optional(),
});
export const approvalCancelSchema = z.strictObject({
  expectedRevision: revision,
  reason: text().min(1),
});
