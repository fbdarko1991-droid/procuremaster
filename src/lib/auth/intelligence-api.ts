import "server-only";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import {
  intelligence,
  processAiJob,
  aiSourceContent,
} from "@/lib/auth/intelligence";
import { readJson } from "@/lib/auth/request-security";
import { aiJobListSchema, evaluationListSchema } from "@/schemas/intelligence";
import { documentContentSchema } from "@/schemas/documents";
import { successResponse } from "@/lib/api-response";
import { documentContentResponse } from "@/lib/documents/content-response";
import { exportEvaluation } from "@/lib/intelligence/export";
import { requireSession } from "@/lib/auth/session";
import { IntelligenceRepository } from "@/repositories/intelligence-repository";
type Context = { params: Promise<{ id: string; documentId?: string }> };
export function intelligenceRoute(
  resource: "jobs" | "evaluations" | "results",
  action: string,
) {
  return async (request: Request, context?: Context) =>
    apiHandler(
      async () => {
        const read = ["list", "get", "export", "approval-options"].includes(
            action,
          ),
          permission =
            resource === "evaluations"
              ? read
                ? "evaluations.read"
                : "evaluations.manage"
              : action === "review"
                ? "ai.review"
                : read
                  ? "ai.read"
                  : "ai.manage";
        const service = await intelligence(permission),
          raw = Object.fromEntries(new URL(request.url).searchParams);
        if (action === "approval-options") {
          const q = z.strictObject({ procurementId: z.uuid() }).parse(raw),
            { client } = await requireSession("evaluations.read");
          return new IntelligenceRepository(client).intelligence(
            "evaluations.approval_options",
            q,
            z.array(
              z.object({
                id: z.uuid(),
                reportId: z.uuid(),
                version: z.number().int(),
                title: z.string(),
                summary: z.string(),
                recommendedProposalId: z.uuid(),
                proposalIds: z.array(z.uuid()),
              }),
            ),
          );
        }
        if (action === "list") {
          const q = (
              resource === "jobs" ? aiJobListSchema : evaluationListSchema
            ).parse(raw),
            r =
              resource === "jobs"
                ? await service.jobs(q)
                : await service.evaluations(q);
          return successResponse(r.items, {
            page: q.page,
            pageSize: q.pageSize,
            totalRecords: r.total,
            totalPages: Math.ceil(r.total / q.pageSize),
          });
        }
        if (action === "create")
          return resource === "jobs"
            ? service.enqueue(await readJson(request))
            : service.start(await readJson(request));
        const { id } = await context!.params;
        if (action === "get")
          return resource === "jobs" ? service.job(id) : service.evaluation(id);
        if (action === "export") {
          const q = z
            .strictObject({ format: z.enum(["pdf", "xlsx"]) })
            .parse(raw);
          return exportEvaluation(await service.evaluation(id), q.format);
        }
        const input = await readJson(request, 524288);
        if (action === "process") {
          z.strictObject({}).parse(input);
          return processAiJob(id);
        }
        if (action === "review") return service.review(id, input);
        if (action === "retry") return service.retry(id, input);
        if (action === "cancel") return service.cancel(id, input);
        if (action === "override") return service.override(id, input);
        if (action === "report") return service.report(id, input);
        throw new Error("Unsupported intelligence action");
      },
      {
        mutation: !["list", "get", "export", "approval-options"].includes(
          action,
        ),
      },
    )(request);
}
export async function intelligenceContent(request: Request, context: Context) {
  return apiHandler(async () => {
    const { id, documentId } = await context.params,
      q = documentContentSchema.parse(
        Object.fromEntries(new URL(request.url).searchParams),
      );
    return documentContentResponse(
      await aiSourceContent(
        id,
        documentId!,
        q.versionId,
        q.disposition === "download" ? "DOWNLOAD" : "VIEW",
      ),
      q.disposition === "download",
    );
  })(request);
}
