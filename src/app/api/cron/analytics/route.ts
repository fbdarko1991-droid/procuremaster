import { apiHandler } from "@/lib/auth/api-handler";
import { assertApprovalCronAuthorization } from "@/lib/auth/approval-cron";
import { refreshAnalyticsBatch } from "@/lib/auth/analytics-dashboard";

export const maxDuration = 60;
export const GET = apiHandler(async (request) => {
  assertApprovalCronAuthorization(request, process.env);
  return refreshAnalyticsBatch();
});
