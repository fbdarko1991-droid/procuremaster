import { it, expect } from "vitest";
import { assertApprovalCronAuthorization } from "@/lib/auth/approval-cron";
it("requires the exact scheduler bearer secret regardless of caller user agent", () => {
  const env = { CRON_SECRET: "private-test-scheduler-capability" };
  expect(() =>
    assertApprovalCronAuthorization(
      new Request("https://example.test/api/cron/approval-sla", {
        headers: { "user-agent": "vercel-cron/1.0" },
      }),
      env,
    ),
  ).toThrow();
  expect(() =>
    assertApprovalCronAuthorization(
      new Request("https://example.test/api/cron/approval-sla", {
        headers: { authorization: "Bearer incorrect" },
      }),
      env,
    ),
  ).toThrow();
  expect(() =>
    assertApprovalCronAuthorization(
      new Request("https://example.test/api/cron/approval-sla", {
        headers: { authorization: `Bearer ${env.CRON_SECRET}` },
      }),
      env,
    ),
  ).not.toThrow();
});
it("requires private scheduler configuration only at execution", () => {
  expect(() =>
    assertApprovalCronAuthorization(
      new Request("https://example.test/api/cron/approval-sla"),
      {},
    ),
  ).toThrow("CRON_SECRET");
});
