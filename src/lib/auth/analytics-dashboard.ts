import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z, type ZodType } from "zod";
import { requireSession } from "@/lib/auth/session";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { AppError } from "@/lib/errors";

const dashboardSchema = z.object({
  generatedAt: z.string().nullable(),
  refreshAvailable: z.boolean(),
  widgets: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      reportCode: z.string(),
      value: z.string().nullable(),
      unit: z.enum(["count", "days", "hours", "percent", "currency"]),
      currency: z.string().optional(),
    }),
  ),
});

async function callAnalytics<T>(
  client: SupabaseClient,
  name: string,
  schema: ZodType<T>,
  args?: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error?.code === "42501") {
    throw new AppError("FORBIDDEN", "Reporting access is unavailable.", 403);
  }
  const result = schema.safeParse(data);
  if (error || !result.success) {
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "The analytics dashboard could not be loaded. Please try again.",
      503,
    );
  }
  return result.data;
}

function analyticsWorker() {
  const config = parseEnvironment(process.env);
  return createClient(
    config.supabaseUrl,
    requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

export async function getAnalyticsDashboard() {
  const { client } = await requireSession("reports.read");
  return callAnalytics(client, "analytics_dashboard", dashboardSchema);
}

export async function refreshAnalyticsDashboard() {
  const { client, identity } = await requireSession("reports.read");
  await callAnalytics(
    analyticsWorker(),
    "analytics_refresh_dashboard",
    z.object({ processed: z.boolean() }),
    {
      p_user_id: identity.user.id,
    },
  );
  return callAnalytics(client, "analytics_dashboard", dashboardSchema);
}

export async function refreshAnalyticsBatch() {
  return callAnalytics(
    analyticsWorker(),
    "analytics_refresh_batch",
    z.object({
      refreshed: z.number().int().nonnegative(),
      failed: z.number().int().nonnegative(),
    }),
  );
}
