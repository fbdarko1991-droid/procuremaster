import { z } from "zod";
import { decimalSchema, paginationSchema } from "@/schemas/procurement";
import { vendorUploadSchema } from "@/schemas/vendor";
const revision = z.number().int().positive();
const text = (max: number) => z.string().trim().max(max);
export const proposalStatusSchema = z.enum([
  "DRAFT",
  "SUBMITTED",
  "UPDATED",
  "UNDER_REVIEW",
  "CLARIFICATION_REQUIRED",
  "SHORTLISTED",
  "SELECTED",
  "NOT_SHORTLISTED",
  "WITHDRAWN",
]);
export const proposalDocumentRoleSchema = z.enum([
  "PROPOSAL",
  "PRICING",
  "TECHNICAL",
  "SUPPORTING",
]);
export const proposalCreateSchema = z.strictObject({
  invitationId: z.uuid(),
  idempotencyKey: z.uuid(),
});
export const proposalSaveSchema = z.strictObject({
  expectedRevision: revision,
  title: text(255).optional(),
  executiveSummary: text(100000).optional(),
  proposedValue: decimalSchema
    .refine((v) => /[1-9]/.test(v), "Enter a positive amount.")
    .nullable()
    .optional(),
  currencyCode: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  submissionNotes: text(10000).optional(),
  wizardStep: z.number().int().min(1).max(5).optional(),
});
export const proposalSubmitSchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: z.uuid(),
});
export const proposalWithdrawSchema = z.strictObject({
  expectedRevision: revision,
  reason: text(10000).min(1),
});
export const proposalReviewSchema = z.strictObject({
  expectedRevision: revision,
});
export const proposalClarificationRequestSchema = z.strictObject({
  expectedRevision: revision,
  subject: text(255).min(1),
  request: text(10000).min(1),
});
export const proposalClarificationResponseSchema = z.strictObject({
  expectedRevision: revision,
  response: text(10000).min(1),
});
export const proposalClarificationCloseSchema = z.strictObject({
  expectedRevision: revision,
  comment: text(10000).optional(),
});
export const proposalVendorListSchema = paginationSchema
  .extend({
    submittedOnly: z
      .union([
        z.boolean(),
        z.enum(["true", "false"]).transform((value) => value === "true"),
      ])
      .optional(),
    search: text(200).default(""),
    status: proposalStatusSchema.optional(),
  })
  .strict();
export const proposalListSchema = proposalVendorListSchema
  .omit({ submittedOnly: true })
  .extend({
    vendorId: z.uuid().optional(),
    rfpId: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    sort: z.enum(["submitted", "vendor", "status"]).default("submitted"),
    direction: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (v) => !v.from || !v.to || v.from <= v.to,
    "Start date must precede end date.",
  );
export const proposalUploadSchema = vendorUploadSchema.extend({
  role: proposalDocumentRoleSchema.default("PROPOSAL"),
});
export const proposalDocumentListSchema = paginationSchema
  .extend({
    search: text(200).default(""),
    role: proposalDocumentRoleSchema.optional(),
    versionId: z.uuid().optional(),
  })
  .strict();
