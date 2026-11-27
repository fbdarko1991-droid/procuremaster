import "server-only";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import { requireSession } from "@/lib/auth/session";
import { readJson } from "@/lib/auth/request-security";
import { successResponse } from "@/lib/api-response";
import { documentContentResponse } from "@/lib/documents/content-response";
import { documentStorage } from "@/lib/supabase/document-storage";
import {
  mapDocument,
  mapStoredVersion,
  mapVersion,
} from "@/repositories/document-repository";
import { VendorRepository } from "@/repositories/vendor-repository";
import { performanceOperations } from "@/services/performance-operations";

type Operation = keyof typeof performanceOperations;
type Context = { params: Promise<Record<string, string>> };
type RouteParams = Record<string, string>;
const listResult = z.object({
  items: z.array(z.unknown()),
  total: z.number().int().nonnegative(),
});

export function performanceRoute(
  operation: Operation,
  routeParams: RouteParams = {},
  body = true,
) {
  const definition = performanceOperations[operation];
  return (request: Request, context: Context) =>
    apiHandler(
      async () => {
        const { client } = await requireSession(definition.permission);
        const repository = new VendorRepository(client);
        const params = await context.params;
        const ids = Object.fromEntries(
          Object.entries(routeParams).map(([key, param]) => [
            key,
            z.uuid().parse(params[param]),
          ]),
        );
        const query = definition.query?.parse(
          Object.fromEntries(new URL(request.url).searchParams),
        );
        const input = definition.input?.parse(
          body ? await readJson(request) : {},
        );
        const result = await repository.rpc("performance_dispatch", {
          p_operation: operation,
          p_payload: { ...ids, ...query, ...input },
        });
        if (query) {
          const { items, total } = listResult.parse(result);
          return successResponse(items, {
            page: query.page,
            pageSize: query.pageSize,
            totalRecords: total,
            totalPages: Math.ceil(total / query.pageSize),
          });
        }
        if (operation === "compliance.documents")
          return listResult.parse(result).items.map(mapDocument);
        if (operation === "compliance.versions")
          return listResult.parse(result).items.map(mapVersion);
        return result;
      },
      { mutation: !!definition.input },
    )(request);
}

export function performanceEvidence(request: Request, context: Context) {
  return apiHandler(async () => {
    const { client } = await requireSession("performance.evidence.read");
    const { contractId, documentId } = await context.params;
    const query = z
      .strictObject({
        versionId: z.uuid(),
        disposition: z.enum(["view", "download"]).default("view"),
      })
      .parse(Object.fromEntries(new URL(request.url).searchParams));
    const download = query.disposition === "download";
    const version = mapStoredVersion(
      await new VendorRepository(client).rpc("performance_document_access", {
        p_contract_id: z.uuid().parse(contractId),
        p_document_id: z.uuid().parse(documentId),
        p_version_id: query.versionId,
        p_action: download ? "DOWNLOAD" : "VIEW",
      }),
    );
    return documentContentResponse(
      { version, blob: await documentStorage().content(version) },
      download,
    );
  })(request);
}
