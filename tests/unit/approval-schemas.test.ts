import { describe, it, expect } from "vitest";
import {
  approvalStartSchema,
  approvalDecisionSchema,
  approvalSelectSchema,
} from "@/schemas/approvals";
const id = "744f1276-5c68-49fc-9f61-b16b7c92f5ee";
describe("approval governance inputs", () => {
  const packet = {
    procurementId: id,
    proposalIds: [id],
    recommendedProposalId: id,
    businessJustification: "Required service",
    comparisonSummary: "Human comparison",
    budgetAmount: "9999999999999999.99",
    currencyCode: "EUR",
    departmentHeadId: id,
    financeApproverId: id,
    idempotencyKey: id,
  };
  it("preserves exact money and rejects unauthorized actor fields", () => {
    expect(approvalStartSchema.parse(packet).budgetAmount).toBe(
      packet.budgetAmount,
    );
    expect(
      approvalStartSchema.safeParse({ ...packet, organizationId: id }).success,
    ).toBe(false);
    expect(
      approvalStartSchema.safeParse({ ...packet, budgetAmount: 12 }).success,
    ).toBe(false);
  });
  it("requires a recommendation inside a unique shortlist", () => {
    expect(
      approvalStartSchema.safeParse({ ...packet, proposalIds: [] }).success,
    ).toBe(false);
    expect(
      approvalStartSchema.safeParse({ ...packet, proposalIds: [id, id] })
        .success,
    ).toBe(false);
    expect(
      approvalStartSchema.safeParse({
        ...packet,
        recommendedProposalId: crypto.randomUUID(),
      }).success,
    ).toBe(false);
  });
  it("requires reasons for rejection and treats reevaluation as rejection", () => {
    const task = { taskId: id, expectedRevision: 1, idempotencyKey: id };
    expect(
      approvalDecisionSchema.safeParse({
        ...task,
        decision: "REJECTED",
        comments: " ",
      }).success,
    ).toBe(false);
    expect(
      approvalDecisionSchema.safeParse({
        ...task,
        decision: "APPROVED",
        requestReevaluation: true,
      }).success,
    ).toBe(false);
    expect(
      approvalDecisionSchema.safeParse({
        ...task,
        decision: "REJECTED",
        comments: "Please revisit scope",
        requestReevaluation: true,
      }).success,
    ).toBe(true);
  });
  it("rejects stale selection revisions", () => {
    expect(
      approvalSelectSchema.safeParse({ proposalId: id, expectedRevision: 0 })
        .success,
    ).toBe(false);
  });
});
