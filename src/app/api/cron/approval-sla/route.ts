import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { assertApprovalCronAuthorization } from "@/lib/auth/approval-cron";
export const maxDuration = 60;
export const GET = apiHandler(async (request) => {
  assertApprovalCronAuthorization(request, process.env);
  const config = parseEnvironment(process.env),
    client = createClient(
      config.supabaseUrl,
      requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  const { data, error } = await client.rpc("approval_sla_sweep");
  if (error)
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "The approval SLA sweep could not complete.",
      503,
    );
  return z.object({ breached: z.number().int().nonnegative() }).parse(data);
});
