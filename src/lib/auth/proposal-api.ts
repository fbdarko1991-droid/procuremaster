import "server-only";
import { apiHandler } from "@/lib/auth/api-handler";
import { proposals, proposalDocuments } from "@/lib/auth/proposals";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import {
  proposalListSchema,
  proposalVendorListSchema,
  proposalDocumentListSchema,
} from "@/schemas/proposals";
import { completionSchema, documentContentSchema } from "@/schemas/documents";
import { documentContentResponse } from "@/lib/documents/content-response";
type Kind = "vendor" | "manager";
type Context = {
  params: Promise<{
    id: string;
    clarificationId?: string;
    documentId?: string;
  }>;
};
type Action =
  | "list"
  | "get"
  | "create"
  | "save"
  | "submit"
  | "withdraw"
  | "review"
  | "clarify"
  | "respond"
  | "close";
export function proposalRoute(kind: Kind, action: Action) {
  return async (request: Request, context?: Context) =>
    apiHandler(
      async () => {
        const mutation = !["list", "get"].includes(action);
        const service = await proposals(
          kind,
          mutation ? "proposals.manage" : "proposals.read",
        );
        if (action === "list") {
          const q = (
            kind === "vendor" ? proposalVendorListSchema : proposalListSchema
          ).parse(Object.fromEntries(new URL(request.url).searchParams));
          const result = await service.list(q);
          return successResponse(result.items, {
            page: q.page,
            pageSize: q.pageSize,
            totalRecords: result.total,
            totalPages: Math.ceil(result.total / q.pageSize),
          });
        }
        if (action === "create") return service.create(await readJson(request));
        const p = await context!.params;
        if (action === "get") return service.get(p.id);
        const input = await readJson(
          request,
          action === "save" ? 524_288 : 65_536,
        );
        if (action === "respond" || action === "close")
          return service[action](p.id, p.clarificationId!, input);
        return service[action](p.id, input);
      },
      { mutation: !["list", "get"].includes(action) },
    )(request);
}
type DocumentAction =
  "list" | "reserve" | "complete" | "cancel" | "versions" | "content";
export function proposalDocumentRoute(kind: Kind, action: DocumentAction) {
  return async (request: Request, context: Context) =>
    apiHandler(
      async () => {
        const p = await context.params,
          service = await proposalDocuments(kind, p.id, p.clarificationId);
        if (action === "list") {
          const q = proposalDocumentListSchema.parse(
            Object.fromEntries(new URL(request.url).searchParams),
          );
          const result = await service.list(q);
          return successResponse(result.items, {
            page: q.page,
            pageSize: q.pageSize,
            totalRecords: result.total,
            totalPages: Math.ceil(result.total / q.pageSize),
          });
        }
        if (action === "reserve")
          return service.reserve(await readJson(request));
        if (action === "complete" || action === "cancel")
          return service[action](
            completionSchema.parse(await readJson(request)).reservationId,
          );
        if (action === "versions") return service.versions(p.documentId!);
        const q = documentContentSchema.parse(
          Object.fromEntries(new URL(request.url).searchParams),
        );
        return documentContentResponse(
          await service.content(
            p.documentId!,
            q.versionId,
            q.disposition === "download" ? "DOWNLOAD" : "VIEW",
          ),
          q.disposition === "download",
        );
      },
      { mutation: ["reserve", "complete", "cancel"].includes(action) },
    )(request);
}
