import "server-only";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { exportReport } from "@/lib/reporting-export";
import { reportFormatSchema, reportResultSchema } from "@/schemas/reporting";

const claimSchema = z.union([
  z.object({
    processed: z.literal(true),
    id: z.uuid(),
    leaseToken: z.uuid(),
    path: z.string().nullable(),
    previousPath: z.string().nullable(),
    format: reportFormatSchema.nullable(),
    report: reportResultSchema,
  }),
  z.strictObject({
    processed: z.literal(true),
    previousPath: z.string().nullable(),
  }),
]);
const bucket = "attachments";

export function reportingWorker() {
  const env = parseEnvironment(process.env);
  const client = createClient(
    env.supabaseUrl,
    requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
  async function rpc(name: string, input: Record<string, unknown>) {
    const { data, error } = await client.rpc(name, input);
    if (error)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "Report processing is temporarily unavailable.",
        503,
      );
    return data as unknown;
  }

  return async function runOne(id?: string) {
    const value = await rpc("reporting_worker_claim", { p_id: id ?? null });
    if (value === null) return false;
    const job = claimSchema.parse(value);
    const storage = client.storage.from(bucket);
    if (job.previousPath)
      await storage.remove([job.previousPath]).catch(() => undefined);
    if (!("id" in job)) return true;
    const finish = (success: boolean, sha256?: string, size?: number) =>
      rpc("reporting_worker_finish", {
        p_id: job.id,
        p_lease_token: job.leaseToken,
        p_success: success,
        p_sha256: sha256 ?? null,
        p_size: size ?? null,
      });
    try {
      if (job.format && job.path) {
        const response = await exportReport(job.report, job.format);
        const bytes = await response.arrayBuffer();
        const hash = createHash("sha256")
          .update(Buffer.from(bytes))
          .digest("hex");
        const { error } = await storage.upload(job.path, bytes, {
          contentType: response.headers.get("content-type") ?? undefined,
          upsert: false,
        });
        if (error) throw new Error("Report upload failed");
        const saved = await finish(true, hash, bytes.byteLength);
        if (saved !== true) await storage.remove([job.path]);
      } else {
        await finish(true);
      }
    } catch {
      // A published file is protected by the existing immutable object trigger,
      // including when completion succeeded but the worker lost the response.
      if (job.path) await storage.remove([job.path]).catch(() => undefined);
      await finish(false).catch(() => undefined);
    }
    return true;
  };
}
