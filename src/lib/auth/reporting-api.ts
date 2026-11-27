import "server-only";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import { requireSession } from "@/lib/auth/session";
import { readJson } from "@/lib/auth/request-security";
import { documentContentResponse } from "@/lib/documents/content-response";
import { documentStorage } from "@/lib/supabase/document-storage";
import { AppError } from "@/lib/errors";
import { mapStoredVersion } from "@/repositories/document-repository";
import { VendorRepository } from "@/repositories/vendor-repository";
import {
  reportCatalogSchema,
  reportCodeSchema,
  reportRunInputSchema,
  reportRunSchema,
} from "@/schemas/reporting";
import { reportingWorker } from "@/services/reporting-worker";

type Context = { params: Promise<{ id?: string }> };
type Action = "catalog" | "list" | "create" | "get" | "process" | "download";

export function reportingRoute(action: Action) {
  return (request: Request, context: Context) =>
    apiHandler(
      async () => {
        const { client } = await requireSession("reports.read");
        const repository = new VendorRepository(client);
        const dispatch = (
          operation: string,
          payload: Record<string, unknown> = {},
        ) =>
          repository.rpc("reporting_dispatch", {
            p_operation: operation,
            p_payload: payload,
          });
        if (action === "catalog")
          return parseOutput(reportCatalogSchema, await dispatch("catalog"));
        if (action === "list") {
          const query = z
            .strictObject({ code: reportCodeSchema.optional() })
            .parse(Object.fromEntries(new URL(request.url).searchParams));
          return parseOutput(
            z.array(reportRunSchema),
            await dispatch("runs.list", query),
          );
        }
        if (action === "create")
          return parseOutput(
            reportRunSchema,
            await dispatch(
              "runs.create",
              reportRunInputSchema.parse(await readJson(request)),
            ),
          );
        const id = z.uuid().parse((await context.params).id);
        if (action === "download") {
          const version = mapStoredVersion(
            await dispatch("runs.download", { id }),
          );
          return documentContentResponse(
            { version, blob: await documentStorage().content(version) },
            true,
          );
        }
        const run = parseOutput(
          reportRunSchema,
          await dispatch("runs.get", { id }),
        );
        if (
          action === "process" &&
          (run.status === "QUEUED" || run.status === "PROCESSING")
        ) {
          await reportingWorker()(id);
          return parseOutput(
            reportRunSchema,
            await dispatch("runs.get", { id }),
          );
        }
        return run;
      },
      { mutation: action === "create" || action === "process" },
    )(request);
}

function parseOutput<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success)
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "The report could not be loaded safely.",
      503,
    );
  return result.data;
}
