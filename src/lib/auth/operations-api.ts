import "server-only";
import { apiHandler } from "@/lib/auth/api-handler";
import { operations, operationsDocuments } from "@/lib/auth/operations";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import {
  contractListSchema,
  poListSchema,
  invoiceListSchema,
  operationListSchema,
} from "@/schemas/operations";
import {
  documentListSchema,
  documentContentSchema,
  completionSchema,
} from "@/schemas/documents";
import { documentContentResponse } from "@/lib/documents/content-response";
import type { OperationResource } from "@/services/operations-service";
type Context = { params: Promise<{ id: string; documentId?: string }> };
export function operationsRoute(
  resource: OperationResource | "dashboard",
  action: string,
  vendor = false,
) {
  return async (request: Request, context?: Context) =>
    apiHandler(
      async () => {
        const mutation = !["list", "get", "eligible", "dashboard"].includes(
            action,
          ),
          service = await operations(resource, mutation, vendor),
          raw = Object.fromEntries(new URL(request.url).searchParams);
        if (resource === "dashboard") return service.dashboard();
        if (action === "list" || action === "eligible") {
          const schemas = {
              contracts: contractListSchema,
              pos: poListSchema,
              invoices: invoiceListSchema,
            },
            q = (
              action === "eligible" ? operationListSchema : schemas[resource]
            ).parse(raw),
            r =
              action === "eligible"
                ? await service.eligible(q)
                : await service.list(resource, q);
          return successResponse(r.items, {
            page: q.page,
            pageSize: q.pageSize,
            totalRecords: r.total,
            totalPages: Math.ceil(r.total / q.pageSize),
          });
        }
        if (action === "create")
          return service.create(resource, await readJson(request, 524288));
        if (action === "sweep") return service.sweep();
        const { id } = await context!.params;
        if (action === "get") return service.get(resource, id);
        const input = await readJson(request, 524288);
        if (action === "save") return service.save(resource, id, input);
        return service.action(resource, action, id, input);
      },
      { mutation: !["list", "get", "eligible", "dashboard"].includes(action) },
    )(request);
}
export function operationsDocumentRoute(
  resource: OperationResource,
  action: "list" | "reserve" | "complete" | "cancel" | "versions" | "content",
  vendor = false,
) {
  return async (request: Request, context: Context) =>
    apiHandler(
      async () => {
        const p = await context.params,
          service = await operationsDocuments(
            resource,
            p.id,
            ["reserve", "complete", "cancel"].includes(action),
            vendor,
          ),
          raw = Object.fromEntries(new URL(request.url).searchParams);
        if (action === "list") {
          const q = documentListSchema.parse(raw),
            r = await service.list(q);
          return successResponse(r.items, {
            page: q.page,
            pageSize: q.pageSize,
            totalRecords: r.total,
            totalPages: Math.ceil(r.total / q.pageSize),
          });
        }
        if (action === "reserve")
          return service.reserve(await readJson(request));
        if (action === "complete" || action === "cancel")
          return service[action](
            completionSchema.parse(await readJson(request)).reservationId,
          );
        if (action === "versions") return service.versions(p.documentId!);
        const q = documentContentSchema.parse(raw);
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
