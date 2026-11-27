import "server-only";
import { apiHandler } from "@/lib/auth/api-handler";
import { approvals, approvalDocuments } from "@/lib/auth/approvals";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import { approvalListSchema, approvalContextSchema } from "@/schemas/approvals";
import { documentContentSchema, documentListSchema } from "@/schemas/documents";
import { documentContentResponse } from "@/lib/documents/content-response";
type Context = { params: Promise<{ id: string; documentId?: string }> };
type Action =
  | "list"
  | "get"
  | "candidates"
  | "approvers"
  | "start"
  | "decide"
  | "select"
  | "cancel"
  | "sweep";
export function approvalRoute(action: Action) {
  return async (request: Request, context?: Context) =>
    apiHandler(
      async () => {
        const permission = [
          "start",
          "candidates",
          "approvers",
          "cancel",
          "sweep",
        ].includes(action)
          ? "approvals.manage"
          : action === "select"
            ? "approvals.select"
            : action === "decide"
              ? "approvals.decide"
              : "approvals.read";
        const service = await approvals(permission);
        const raw = Object.fromEntries(new URL(request.url).searchParams);
        if (action === "list") {
          const q = approvalListSchema.parse(raw),
            r = await service.list(q);
          return successResponse(r.items, {
            page: q.page,
            pageSize: q.pageSize,
            totalRecords: r.total,
            totalPages: Math.ceil(r.total / q.pageSize),
          });
        }
        if (action === "candidates" || action === "approvers")
          return service[action](approvalContextSchema.parse(raw));
        if (action === "sweep") return service.sweep();
        if (action === "start")
          return service.start(await readJson(request, 524288));
        const { id } = await context!.params;
        if (action === "get") return service.get(id);
        return service[action](id, await readJson(request, 65536));
      },
      {
        mutation: !["list", "get", "candidates", "approvers"].includes(action),
      },
    )(request);
}
export function approvalDocumentRoute(action: "list" | "content") {
  return async (request: Request, context: Context) =>
    apiHandler(async () => {
      const { id, documentId } = await context.params,
        service = await approvalDocuments(id);
      const raw = Object.fromEntries(new URL(request.url).searchParams);
      if (action === "list") {
        const q = documentListSchema.parse(raw),
          r = await service.list();
        const items = r.items.filter((d) =>
          d.fileName.toLowerCase().includes(q.search.toLowerCase()),
        );
        const start = (q.page - 1) * q.pageSize;
        return successResponse(items.slice(start, start + q.pageSize), {
          page: q.page,
          pageSize: q.pageSize,
          totalRecords: items.length,
          totalPages: Math.ceil(items.length / q.pageSize),
        });
      }
      const q = documentContentSchema.parse(raw);
      return documentContentResponse(
        await service.content(
          documentId!,
          q.versionId,
          q.disposition === "download" ? "DOWNLOAD" : "VIEW",
        ),
        q.disposition === "download",
      );
    })(request);
}
