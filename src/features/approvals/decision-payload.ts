import type { ApprovalTask } from "@/types/approvals";
export function approvalDecisionPayload(
  task: Pick<ApprovalTask, "id" | "stepNumber">,
  expectedRevision: number,
  values: {
    decision: "APPROVED" | "REJECTED";
    comments: string;
    requestReevaluation: boolean;
  },
  idempotencyKey: string,
) {
  return {
    taskId: task.id,
    expectedRevision,
    idempotencyKey,
    decision: values.decision,
    ...(values.comments.trim() ? { comments: values.comments.trim() } : {}),
    requestReevaluation:
      task.stepNumber === 1 &&
      values.decision === "REJECTED" &&
      values.requestReevaluation,
  };
}
