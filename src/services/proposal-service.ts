import "server-only";
import { z } from "zod";
import * as s from "@/schemas/proposals";
import {
  ProposalRepository,
  proposalDetailResult,
  proposalSummaryResult,
} from "@/repositories/proposal-repository";
import { paged } from "@/repositories/vendor-repository";
export class ProposalService {
  constructor(
    private readonly repository: ProposalRepository,
    private readonly kind: "vendor" | "manager",
  ) {}
  list(input: unknown) {
    const data = (
      this.kind === "vendor" ? s.proposalVendorListSchema : s.proposalListSchema
    ).parse(input);
    return this.repository.proposal(
      `${this.kind}.list`,
      data,
      paged(proposalSummaryResult),
    );
  }
  get(id: string) {
    return this.repository.proposal(
      `${this.kind}.get`,
      { id: z.uuid().parse(id) },
      proposalDetailResult,
    );
  }
  create(input: unknown) {
    return this.repository.proposal(
      "vendor.create",
      s.proposalCreateSchema.parse(input),
      proposalDetailResult,
    );
  }
  save(id: string, input: unknown) {
    return this.action("vendor.save", id, input, s.proposalSaveSchema);
  }
  submit(id: string, input: unknown) {
    return this.action("vendor.submit", id, input, s.proposalSubmitSchema);
  }
  withdraw(id: string, input: unknown) {
    return this.action("vendor.withdraw", id, input, s.proposalWithdrawSchema);
  }
  review(id: string, input: unknown) {
    return this.action("manager.review", id, input, s.proposalReviewSchema);
  }
  clarify(id: string, input: unknown) {
    return this.action(
      "clarifications.request",
      id,
      input,
      s.proposalClarificationRequestSchema,
    );
  }
  respond(id: string, clarificationId: string, input: unknown) {
    return this.action(
      "clarifications.respond",
      id,
      {
        ...s.proposalClarificationResponseSchema.parse(input),
        clarificationId: z.uuid().parse(clarificationId),
      },
      s.proposalClarificationResponseSchema.extend({
        clarificationId: z.uuid(),
      }),
    );
  }
  close(id: string, clarificationId: string, input: unknown) {
    return this.action(
      "clarifications.close",
      id,
      {
        ...s.proposalClarificationCloseSchema.parse(input),
        clarificationId: z.uuid().parse(clarificationId),
      },
      s.proposalClarificationCloseSchema.extend({ clarificationId: z.uuid() }),
    );
  }
  private action(
    operation: string,
    id: string,
    input: unknown,
    schema: z.ZodType<Record<string, unknown>>,
  ) {
    return this.repository.proposal(
      operation,
      { ...schema.parse(input), id: z.uuid().parse(id) },
      proposalDetailResult,
    );
  }
}
