import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { VendorRepository } from "@/repositories/vendor-repository";
import { approvalStatusSchema } from "@/schemas/approvals";
const id = z.uuid(),
  s = z.string(),
  n = z.number(),
  nullable = s.nullable();
export const approvalSummaryResult = z.object({
  priority: s,
  id,
  code: s,
  procurementId: id,
  procurementCode: s,
  title: s,
  status: approvalStatusSchema,
  currentStepNumber: n.int(),
  attemptNumber: n.int(),
  revision: n.int(),
  startedAt: s,
  completedAt: nullable,
  recommendedVendorName: s,
  budgetAmount: s,
  currencyCode: s,
  overdueCount: n.int(),
  selectedProposalId: id.nullable(),
});
export const approvalCandidateResult = z.object({
  proposalId: id,
  proposalVersionId: id,
  proposalCode: s,
  vendorName: s,
  title: s,
  proposedValue: s,
  currencyCode: s,
});
export const approvalApproversResult = z.object({
  departmentHeads: z.array(z.object({ id, name: s })),
  financeApprovers: z.array(z.object({ id, name: s })),
});
export const approvalDetailResult = approvalSummaryResult.extend({
  evaluationReport: z
    .object({
      evaluationId: id,
      reportId: id,
      version: n.int(),
      summary: s,
      narrative: s,
      recommendation: s,
      confidence: n,
      vendors: z.array(
        z.object({ vendorName: s, proposedValue: s, currencyCode: s }),
      ),
    })
    .nullable()
    .optional(),
  packet: z.object({
    businessJustification: s,
    comparisonSummary: s,
    budgetAmount: s,
    currencyCode: s,
    recommendedProposalId: id,
    shortlisted: z.array(approvalCandidateResult),
    authorship: z.literal("HUMAN"),
  }),
  tasks: z.array(
    z.object({
      id,
      code: s,
      workflowId: id,
      stepNumber: n.int(),
      stepName: s,
      status: z.enum([
        "PENDING",
        "APPROVED",
        "REJECTED",
        "CANCELLED",
        "EXPIRED",
      ]),
      assignedUserId: id,
      assignedName: s,
      dueAt: s,
      completedAt: nullable,
      decision: z.enum(["APPROVED", "REJECTED"]).nullable(),
      comments: nullable,
      slaStatus: z.enum(["ON_TRACK", "BREACHED", "COMPLETED"]),
      elapsedHours: n,
      slaTargetHours: n,
    }),
  ),
  history: z.array(
    z.object({ id, type: s, description: s, actorName: s, createdAt: s }),
  ),
  canDecide: z.boolean(),
  canSelect: z.boolean(),
});
export class ApprovalRepository extends VendorRepository {
  override async rpc(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    try {
      return await super.rpc(name, args);
    } catch (error) {
      if (error instanceof AppError && error.code === "CONFLICT")
        throw new AppError(
          "CONFLICT",
          "This approval changed or its evidence is no longer current. Refresh before continuing.",
          409,
        );
      if (error instanceof AppError && error.code === "FORBIDDEN")
        throw new AppError(
          "FORBIDDEN",
          "You are not authorized for this approval action or evidence.",
          403,
        );
      throw error;
    }
  }
  async approval<T>(
    operation: string,
    payload: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const value = await this.rpc("approval_dispatch", {
      p_operation: operation,
      p_payload: payload,
    });
    const parsed = schema.safeParse(value);
    if (!parsed.success)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "This approval could not be loaded safely. Please refresh.",
        503,
      );
    return parsed.data;
  }
}
