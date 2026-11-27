import "server-only";
import { requireSession } from "@/lib/auth/session";
import { IntelligenceRepository } from "@/repositories/intelligence-repository";
import { IntelligenceService } from "@/services/intelligence-service";
import { aiWorker } from "@/services/ai-worker-service";
import { mapStoredVersion } from "@/repositories/document-repository";
import { documentStorage } from "@/lib/supabase/document-storage";
import { z } from "zod";
export async function intelligence(permission = "ai.read") {
  const { client } = await requireSession(permission);
  return new IntelligenceService(new IntelligenceRepository(client));
}
export async function processAiJob(id: string) {
  const { client, identity } = await requireSession("ai.manage"),
    service = new IntelligenceService(new IntelligenceRepository(client));
  await service.job(id);
  await aiWorker().runOne(identity.user.organizationId, id);
  return service.job(id);
}
export async function aiSourceContent(
  jobId: string,
  documentId: string,
  versionId: string | undefined,
  action: "VIEW" | "DOWNLOAD",
) {
  const { client } = await requireSession("ai.read"),
    repository = new IntelligenceRepository(client);
  const version = mapStoredVersion(
    await repository.rpc("ai_document_access", {
      p_job_id: z.uuid().parse(jobId),
      p_document_id: z.uuid().parse(documentId),
      p_version_id: z.uuid().parse(versionId),
      p_action: action,
    }),
  );
  return { version, blob: await documentStorage().content(version) };
}
