import "server-only";
import { requireSession } from "@/lib/auth/session";
import { ApprovalRepository } from "@/repositories/approval-repository";
import { ApprovalService } from "@/services/approval-service";
import { documentStorage } from "@/lib/supabase/document-storage";
import {
  mapDocument,
  mapStoredVersion,
} from "@/repositories/document-repository";
import { z } from "zod";
export async function approvals(permission = "approvals.read") {
  const { client } = await requireSession(permission);
  return new ApprovalService(new ApprovalRepository(client));
}
export async function approvalDocuments(id: string) {
  const { client } = await requireSession("approvals.read"),
    repository = new ApprovalRepository(client),
    workflowId = z.uuid().parse(id);
  return {
    async list() {
      const result = z
        .object({ items: z.array(z.unknown()), total: z.number() })
        .parse(
          await repository.rpc("approval_document_list", {
            p_workflow_id: workflowId,
          }),
        );
      return { items: result.items.map(mapDocument), total: result.total };
    },
    async content(
      documentId: string,
      versionId: string | undefined,
      action: "VIEW" | "DOWNLOAD",
    ) {
      const version = mapStoredVersion(
        await repository.rpc("approval_document_access", {
          p_workflow_id: workflowId,
          p_document_id: z.uuid().parse(documentId),
          p_version_id: versionId ? z.uuid().parse(versionId) : null,
          p_action: action,
        }),
      );
      return { version, blob: await documentStorage().content(version) };
    },
  };
}
