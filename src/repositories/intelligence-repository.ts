import "server-only";
import { z } from "zod";
import { VendorRepository } from "@/repositories/vendor-repository";
import { AppError } from "@/lib/errors";
import { aiJobTypeSchema, aiStatusSchema } from "@/schemas/intelligence";
const id = z.uuid(),
  s = z.string(),
  nullable = s.nullable(),
  n = z.number();
const event = z.object({
  id,
  type: s,
  description: s,
  actorName: s,
  createdAt: s,
});
export const aiJobResult = z.object({
  id,
  code: s,
  jobType: aiJobTypeSchema,
  status: aiStatusSchema,
  entityType: s,
  entityId: id,
  entityLabel: s,
  proposalVersionId: id.nullable(),
  revision: n.int(),
  attemptCount: n.int(),
  failureReason: nullable,
  createdAt: s,
  startedAt: nullable,
  completedAt: nullable,
});
export const aiResult = z.object({
  id,
  jobId: id,
  type: aiJobTypeSchema,
  version: n.int(),
  confidence: n.min(0).max(100),
  summary: s,
  data: z.record(s, z.unknown()),
  reviewStatus: z.enum(["PENDING", "ACCEPTED", "OVERRIDDEN"]),
  revision: n.int(),
  stale: z.boolean(),
  createdAt: s,
});
export const aiJobDetailResult = aiJobResult.extend({
  reviewContext: z.object({
    proposalIds: z.array(id),
    criterionIds: z.array(id),
    proposalDocuments: z.record(s, z.array(id)),
  }),
  documents: z.array(z.object({ id, versionId: id, fileName: s, mimeType: s })),
  results: z.array(aiResult),
  executions: z.array(
    z.object({
      id,
      number: n.int(),
      status: aiStatusSchema,
      modelName: s,
      startedAt: s,
      completedAt: nullable,
      failureReason: nullable,
    }),
  ),
  history: z.array(event),
});
export const evaluationSummaryResult = z.object({
  id,
  procurementId: id,
  procurementCode: s,
  title: s,
  status: z.enum(["NOT_STARTED", "IN_PROGRESS", "COMPLETED"]),
  revision: n.int(),
  version: n.int(),
  stale: z.boolean(),
  createdAt: s,
});
export const evaluationDetailResult = evaluationSummaryResult.extend({
  criteria: z.array(z.object({ id, name: s, weight: s })),
  vendors: z.array(
    z.object({
      proposalId: id,
      proposalVersionId: id,
      vendorId: id,
      vendorName: s,
      proposedValue: s,
      currencyCode: s,
      overallScore: n,
      ranking: n.int(),
      confidence: n,
      components: z.array(
        z.object({
          criterionId: id,
          name: s,
          weight: s,
          score: n,
          weightedScore: n,
          explanation: s,
        }),
      ),
      strengths: z.array(s),
      weaknesses: z.array(s),
    }),
  ),
  recommendation: aiResult.nullable(),
  report: aiResult.nullable(),
  history: z.array(event),
});
export class IntelligenceRepository extends VendorRepository {
  async intelligence<T>(
    operation: string,
    payload: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const value = await this.rpc("ai_dispatch", {
      p_operation: operation,
      p_payload: payload,
    });
    const parsed = schema.safeParse(value);
    if (!parsed.success)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "This intelligence record could not be loaded safely. Refresh and try again.",
        503,
      );
    return parsed.data;
  }
  override async rpc(name: string, args: Record<string, unknown>) {
    try {
      return await super.rpc(name, args);
    } catch (error) {
      if (error instanceof AppError && error.code === "CONFLICT")
        throw new AppError(
          "CONFLICT",
          "This AI job, result or evaluation changed. Refresh before continuing.",
          409,
        );
      throw error;
    }
  }
}
