import { describe, expect, it } from "vitest";
import { approvalDecisionPayload } from "@/features/approvals/decision-payload";
describe("approval decision intent", () => {
  it("preserves explicit approval after the Department Head changes a re-evaluation choice", () => {
    const body = approvalDecisionPayload(
      { id: "business-task", stepNumber: 1 },
      7,
      {
        decision: "APPROVED",
        comments: "  Business need confirmed  ",
        requestReevaluation: true,
      },
      "request-key",
    );
    expect(body).toEqual({
      taskId: "business-task",
      expectedRevision: 7,
      idempotencyKey: "request-key",
      decision: "APPROVED",
      comments: "Business need confirmed",
      requestReevaluation: false,
    });
  });
  it("routes re-evaluation only for a Department Head rejection", () => {
    expect(
      approvalDecisionPayload(
        { id: "business-task", stepNumber: 1 },
        2,
        {
          decision: "REJECTED",
          comments: "Recheck service coverage",
          requestReevaluation: true,
        },
        "key",
      ),
    ).toMatchObject({ decision: "REJECTED", requestReevaluation: true });
    expect(
      approvalDecisionPayload(
        { id: "finance-task", stepNumber: 2 },
        3,
        {
          decision: "REJECTED",
          comments: "Budget needs correction",
          requestReevaluation: true,
        },
        "key",
      ),
    ).toMatchObject({ decision: "REJECTED", requestReevaluation: false });
  });
  it("keeps the caller's stable retry key and revision and omits blank optional comments", () => {
    const body = approvalDecisionPayload(
      { id: "finance-task", stepNumber: 2 },
      9,
      { decision: "APPROVED", comments: "  ", requestReevaluation: false },
      "same-request",
    );
    expect(body).toMatchObject({
      idempotencyKey: "same-request",
      expectedRevision: 9,
    });
    expect(body).not.toHaveProperty("comments");
  });
});
