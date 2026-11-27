import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { VendorRepository } from "@/repositories/vendor-repository";
import { proposalStatusSchema } from "@/schemas/proposals";
const str = z.string(),
  id = z.uuid(),
  nullable = str.nullable();
export const proposalCompletenessResult = z.object({
  executiveSummary: z.boolean(),
  pricing: z.boolean(),
  proposalDocument: z.boolean(),
  compliance: z.boolean(),
  complete: z.boolean(),
  missing: z.array(str),
});
export const proposalSummaryResult = z.object({
  id,
  code: nullable,
  rfpId: id,
  rfpCode: str,
  rfpTitle: str,
  vendorId: id,
  vendorName: str,
  title: str,
  status: proposalStatusSchema,
  currentVersionNumber: z.number().int(),
  submittedAt: nullable,
  withdrawnAt: nullable,
  proposedValue: nullable,
  currencyCode: str,
  aiStatus: z.enum(["PENDING", "PROCESSING", "COMPLETED", "FAILED"]),
  revision: z.number().int(),
  deadline: str,
  locked: z.boolean(),
  completeness: proposalCompletenessResult,
});
const event = z.object({
  id,
  type: str,
  description: str,
  actorName: str,
  createdAt: str,
});
export const proposalDetailResult = proposalSummaryResult.extend({
  invitationId: id,
  draft: z
    .object({
      title: str,
      executiveSummary: str,
      proposedValue: nullable,
      currencyCode: str,
      submissionNotes: str,
      revision: z.number().int(),
      wizardStep: z.number().int(),
      updatedAt: str,
    })
    .nullable(),
  versions: z.array(
    z.object({
      id,
      versionNumber: z.number().int(),
      title: str,
      executiveSummary: str,
      proposedValue: str,
      currencyCode: str,
      submissionNotes: str,
      authorName: str,
      createdAt: str,
    }),
  ),
  clarifications: z.array(
    z.object({
      id,
      subject: str,
      request: str,
      response: nullable,
      status: z.enum([
        "OPEN",
        "AWAITING_VENDOR_RESPONSE",
        "RESPONDED",
        "CLOSED",
      ]),
      revision: z.number().int(),
      requestedByName: str,
      respondedByName: nullable,
      requestedAt: str,
      respondedAt: nullable,
      closedAt: nullable,
    }),
  ),
  history: z.array(event),
  lateAttempts: z.array(event),
});
const late = z.object({
  businessError: z.object({ code: z.literal("DEADLINE_PASSED"), message: str }),
});
export function assertProposalBusinessResult(value: unknown): unknown {
  if (late.safeParse(value).success)
    throw new AppError(
      "WORKFLOW_ERROR",
      "The published submission deadline has passed.",
      409,
    );
  return value;
}
export class ProposalRepository extends VendorRepository {
  async proposal<T>(
    operation: string,
    payload: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const value = assertProposalBusinessResult(
      await this.rpc("proposal_dispatch", {
        p_operation: operation,
        p_payload: payload,
      }),
    );
    const parsed = schema.safeParse(value);
    if (!parsed.success)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "This proposal could not be loaded safely. Please refresh.",
        503,
      );
    return parsed.data;
  }
  async documentRpc(name: string, args: Record<string, unknown>) {
    return assertProposalBusinessResult(await this.rpc(name, args));
  }
}
