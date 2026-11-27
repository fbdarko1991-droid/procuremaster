import { apiHandler } from "@/lib/auth/api-handler";
import { assertApprovalCronAuthorization } from "@/lib/auth/approval-cron";
import { reportingWorker } from "@/services/reporting-worker";

export const maxDuration = 60;
export const GET = apiHandler(async (request) => {
  assertApprovalCronAuthorization(request, process.env);
  const run = reportingWorker();
  let processed = 0;
  while (processed < 2 && (await run())) processed++;
  return { processed };
});
