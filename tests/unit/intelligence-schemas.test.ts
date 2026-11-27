import { it, expect } from "vitest";
import {
  aiReviewSchema,
  aiOutputSchema,
  evaluationOverrideSchema,
} from "@/schemas/intelligence";
it("requires a reason for AI overrides and validates bounded confidence", () => {
  expect(
    aiReviewSchema.safeParse({
      expectedRevision: 1,
      action: "OVERRIDE",
      data: { fields: [] },
    }).success,
  ).toBe(false);
  expect(
    aiOutputSchema.safeParse({ confidence: 101, summary: "Summary", data: {} })
      .success,
  ).toBe(false);
});
it("rejects actor injection and scores outside the evaluation scale", () => {
  const id = "744f1276-5c68-49fc-9f61-b16b7c92f5ee";
  const input = {
    expectedRevision: 1,
    proposalId: id,
    criterionId: id,
    score: 90,
    reason: "Verified delivery evidence",
  };
  expect(evaluationOverrideSchema.safeParse(input).success).toBe(true);
  expect(
    evaluationOverrideSchema.safeParse({ ...input, score: 100.01 }).success,
  ).toBe(false);
  expect(
    evaluationOverrideSchema.safeParse({ ...input, organizationId: id })
      .success,
  ).toBe(false);
});
