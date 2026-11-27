import { z } from "zod";
import { paginationSchema } from "@/schemas/procurement";
const id = z.uuid(),
  revision = z.number().int().positive(),
  text = (max = 10000) => z.string().trim().max(max),
  score = z.number().min(0).max(100),
  strings = z.array(text()).max(100);
export const aiJobTypeSchema = z.enum([
  "DOCUMENT_EXTRACTION",
  "COMPLIANCE_REVIEW",
  "VENDOR_SCORING",
  "VENDOR_RECOMMENDATION",
  "COMPARISON_REPORT",
  "RFP_GENERATION",
  "CONTRACT_EXTRACTION",
  "RENEWAL_RECOMMENDATION",
]);
export const renewalRecommendationDataSchema = z.strictObject({
  recommendation: z.enum(["RENEW", "RENEW_WITH_CONDITIONS", "DO_NOT_RENEW"]),
  summary: text(100000).min(1),
  strengths: strings,
  concerns: strings,
});
export const aiStatusSchema = z.enum([
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
]);
export const aiSourceSchema = z.strictObject({
  documentId: id,
  versionId: id,
  locator: text(255).min(1),
  quote: text(1000),
  verified: z.boolean().default(false),
});
export const aiFieldSchema = z
  .strictObject({
    key: text(100).regex(/^[A-Za-z][A-Za-z0-9_.-]*$/),
    label: text(255).min(1),
    value: text(10000).nullable(),
    confidence: score,
    sources: z.array(aiSourceSchema).max(30),
  })
  .refine(
    (v) => v.value === null || v.sources.length > 0,
    "Extracted values require pinned source references.",
  );
export const extractionDataSchema = z.strictObject({
  fields: z.array(aiFieldSchema).max(200),
  missingInformation: strings,
  risks: strings,
});
export const complianceDataSchema = z.strictObject({
  status: z.enum(["COMPLIANT", "NEEDS_REVIEW", "INCOMPLETE"]),
  score,
  risks: strings,
  missingDocuments: strings,
  sources: z.array(aiSourceSchema).max(100),
});
export const scoringDataSchema = z.strictObject({
  vendors: z
    .array(
      z.strictObject({
        proposalId: id,
        components: z
          .array(
            z.strictObject({
              criterionId: id,
              score,
              explanation: text(10000).min(1),
              sources: z.array(aiSourceSchema).max(30),
            }),
          )
          .min(1)
          .max(100),
        strengths: strings,
        weaknesses: strings,
        confidence: score,
      }),
    )
    .min(1)
    .max(100),
});
export const recommendationDataSchema = z.strictObject({
  recommendedProposalId: id,
  reasoning: text(100000).min(1),
  strengths: strings,
  risks: strings,
});
export const comparisonDataSchema = z.strictObject({
  executiveSummary: text(100000).min(1),
  narrative: text(100000).min(1),
});
export const aiOutputSchema = z.strictObject({
  confidence: score,
  summary: text(100000),
  data: z.record(z.string(), z.unknown()),
});
export const aiJobListSchema = paginationSchema
  .extend({
    search: text(200).default(""),
    status: aiStatusSchema.optional(),
    jobType: aiJobTypeSchema.optional(),
    entityId: id.optional(),
  })
  .strict();
export const aiEnqueueSchema = z.strictObject({
  proposalId: id,
  jobType: z.enum(["DOCUMENT_EXTRACTION", "COMPLIANCE_REVIEW"]),
  idempotencyKey: id,
});
export const aiRetrySchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: id,
});
export const aiCancelSchema = z.strictObject({
  expectedRevision: revision,
  reason: text().min(1),
});
export const aiReviewSchema = z
  .strictObject({
    expectedRevision: revision,
    action: z.enum(["ACCEPT", "OVERRIDE"]),
    reason: text().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
    summary: text(100000).optional(),
  })
  .refine(
    (v) => v.action !== "OVERRIDE" || !!v.reason?.trim(),
    "An override reason is required.",
  )
  .refine(
    (v) => v.action !== "OVERRIDE" || v.data !== undefined,
    "Supply the corrected data.",
  )
  .refine(
    (v) =>
      v.action !== "ACCEPT" ||
      (v.data === undefined && v.summary === undefined),
    "Accept the existing output or submit a reasoned correction.",
  );
export const evaluationListSchema = paginationSchema
  .extend({ search: text(200).default(""), procurementId: id.optional() })
  .strict();
export const evaluationStartSchema = z.strictObject({
  procurementId: id,
  idempotencyKey: id,
});
export const evaluationOverrideSchema = z.strictObject({
  expectedRevision: revision,
  proposalId: id,
  criterionId: id,
  score,
  reason: text().min(1),
});
export const evaluationReportSchema = z.strictObject({
  expectedRevision: revision,
  idempotencyKey: id,
});
