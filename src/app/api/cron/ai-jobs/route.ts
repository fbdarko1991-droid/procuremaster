import { apiHandler } from "@/lib/auth/api-handler";
import { assertApprovalCronAuthorization } from "@/lib/auth/approval-cron";
import { aiWorker } from "@/services/ai-worker-service";
export const maxDuration = 300;
export const GET = apiHandler(async (request) => {
  assertApprovalCronAuthorization(request, process.env);
  return aiWorker().runOne();
});
