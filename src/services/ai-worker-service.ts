import "server-only";
import { z } from "zod";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { aiJobResult } from "@/repositories/intelligence-repository";
import { mapStoredVersion } from "@/repositories/document-repository";
import { documentStorage } from "@/lib/supabase/document-storage";
import { prepareAiDocument } from "@/lib/intelligence/documents";
import {
  GeminiProvider,
  type GeminiInput,
  type GeminiOutput,
} from "@/lib/intelligence/gemini";
import { validateAiOutput } from "@/lib/intelligence/output";
import type { DocumentStorage } from "@/services/document-service";
const claimSchema = z.object({
  job: aiJobResult,
  leaseToken: z.uuid(),
  executionId: z.uuid(),
  modelName: z.string(),
  prompt: z.object({
    id: z.uuid(),
    systemPrompt: z.string(),
    userPromptTemplate: z.string(),
  }),
  input: z.record(z.string(), z.unknown()),
  reviewContext: z.object({
    proposalIds: z.array(z.uuid()),
    criterionIds: z.array(z.uuid()),
    proposalDocuments: z.record(z.string(), z.array(z.uuid())),
  }),
  documents: z.array(z.unknown()),
});
const failed = () =>
  new AppError(
    "AI_PROCESSING_FAILED",
    "AI processing could not complete. Retry or continue with manual review.",
    503,
  );
export class AiWorkerService {
  constructor(
    private readonly client: SupabaseClient,
    private readonly storage: DocumentStorage,
    private readonly generator?: (input: GeminiInput) => Promise<GeminiOutput>,
  ) {}
  private async rpc(name: string, args: Record<string, unknown>) {
    const { data, error } = await this.client.rpc(name, args);
    if (error) throw failed();
    return data as unknown;
  }
  async runOne(organizationId?: string, jobId?: string) {
    const raw = await this.rpc("ai_worker_claim", {
      p_organization_id: organizationId ? z.uuid().parse(organizationId) : null,
      p_job_id: jobId ? z.uuid().parse(jobId) : null,
    });
    if (raw === null)
      return { processed: false, jobId: null, completed: false };
    const c = claimSchema.parse(raw);
    try {
      const generate =
        this.generator ??
        ((input: GeminiInput) =>
          new GeminiProvider(
            requireSecret(process.env, "GOOGLE_GEMINI_API_KEY"),
          ).generate(input));
      // Require configuration before transferring large private files.
      if (!this.generator) requireSecret(process.env, "GOOGLE_GEMINI_API_KEY");
      const versions = c.documents
          .map(mapStoredVersion)
          .sort((a, b) => a.id.localeCompare(b.id)),
        documents = [];
      if (
        ["DOCUMENT_EXTRACTION", "CONTRACT_EXTRACTION"].includes(c.job.jobType)
      )
        for (const version of versions) {
          const authorized = mapStoredVersion(
            await this.rpc("ai_worker_document", {
              p_job_id: c.job.id,
              p_lease_token: c.leaseToken,
              p_document_id: version.documentId,
              p_version_id: version.id,
            }),
          );
          documents.push(
            await prepareAiDocument(
              authorized,
              await this.storage.content(authorized),
            ),
          );
        }
      const blocks = Object.fromEntries(
        documents.flatMap((d) =>
          d.blocks.map((b) => [`${d.version.id}|${b.locator}`, b.text]),
        ),
      );
      const context = {
        ...c.reviewContext,
        documents: versions.map((v) => ({
          documentId: v.documentId,
          versionId: v.id,
        })),
        blocks,
      };
      const result = await generate({
        jobType: c.job.jobType,
        modelName: c.modelName,
        prompt: c.prompt,
        input: c.input,
        documents,
        context,
      });
      const output = validateAiOutput(c.job.jobType, result.output, context);
      if (c.job.jobType === "RFP_GENERATION") {
        const expected = z
            .array(z.object({ key: z.string() }))
            .parse(c.input.sections)
            .map((s) => s.key),
          actual = z
            .array(z.object({ key: z.string() }))
            .parse(output.data.sections)
            .map((s) => s.key);
        if (
          new Set(actual).size !== actual.length ||
          actual.length !== expected.length ||
          expected.some((key) => !actual.includes(key))
        )
          throw failed();
      }
      await this.rpc("ai_worker_complete", {
        p_job_id: c.job.id,
        p_lease_token: c.leaseToken,
        p_result: output,
        p_usage: result.usage,
      });
      return { processed: true, jobId: c.job.id, completed: true };
    } catch (error) {
      const reason =
        error instanceof AppError && error.code === "AI_PROCESSING_FAILED"
          ? error.message
          : "AI provider configuration or processing is unavailable. Manual review remains available.";
      await this.rpc("ai_worker_fail", {
        p_job_id: c.job.id,
        p_lease_token: c.leaseToken,
        p_reason: reason,
      }).catch(() => undefined);
      return { processed: true, jobId: c.job.id, completed: false };
    }
  }
}
export function aiWorker() {
  const config = parseEnvironment(process.env);
  const client = createClient(
    config.supabaseUrl,
    requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
  return new AiWorkerService(client, documentStorage());
}
