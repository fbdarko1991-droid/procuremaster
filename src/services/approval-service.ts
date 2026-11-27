import "server-only";
import { z } from "zod";
import * as s from "@/schemas/approvals";
import {
  ApprovalRepository,
  approvalSummaryResult,
  approvalDetailResult,
  approvalCandidateResult,
  approvalApproversResult,
} from "@/repositories/approval-repository";
import { paged } from "@/repositories/vendor-repository";
export class ApprovalService {
  constructor(private readonly repository: ApprovalRepository) {}
  list(input: unknown) {
    return this.repository.approval(
      "list",
      s.approvalListSchema.parse(input),
      paged(approvalSummaryResult),
    );
  }
  get(id: string) {
    return this.repository.approval(
      "get",
      { id: z.uuid().parse(id) },
      approvalDetailResult,
    );
  }
  candidates(input: unknown) {
    return this.repository.approval(
      "candidates",
      s.approvalContextSchema.parse(input),
      z.array(approvalCandidateResult),
    );
  }
  approvers(input: unknown) {
    return this.repository.approval(
      "approvers",
      s.approvalContextSchema.parse(input),
      approvalApproversResult,
    );
  }
  start(input: unknown) {
    return this.repository.approval(
      "start",
      s.approvalStartSchema.parse(input),
      approvalDetailResult,
    );
  }
  decide(id: string, input: unknown) {
    return this.repository.approval(
      "decide",
      { ...s.approvalDecisionSchema.parse(input), id: z.uuid().parse(id) },
      approvalDetailResult,
    );
  }
  select(id: string, input: unknown) {
    return this.repository.approval(
      "select",
      { ...s.approvalSelectSchema.parse(input), id: z.uuid().parse(id) },
      approvalDetailResult,
    );
  }
  cancel(id: string, input: unknown) {
    return this.repository.approval(
      "cancel",
      { ...s.approvalCancelSchema.parse(input), id: z.uuid().parse(id) },
      approvalDetailResult,
    );
  }
  sweep() {
    return this.repository.approval(
      "sla.sweep",
      {},
      z.object({ breached: z.number().int().nonnegative() }),
    );
  }
}
