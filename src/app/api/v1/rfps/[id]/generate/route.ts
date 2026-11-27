import { apiHandler } from "@/lib/auth/api-handler";
import { readJson } from "@/lib/auth/request-security";
import { rfpGenerateSchema } from "@/schemas/procurement";
import { requireSession } from "@/lib/auth/session";
import {
  IntelligenceRepository,
  aiJobDetailResult,
} from "@/repositories/intelligence-repository";
import { IntelligenceService } from "@/services/intelligence-service";
import { aiWorker } from "@/services/ai-worker-service";
import { AppError } from "@/lib/errors";
import { z } from "zod";
import { rfpSectionSchema } from "@/schemas/procurement";
export const maxDuration = 300;
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(
    async () => {
      const input = rfpGenerateSchema.parse(await readJson(request));
      const { client, identity } = await requireSession("rfps.manage"),
        repository = new IntelligenceRepository(client),
        service = new IntelligenceService(repository);
      const job = aiJobDetailResult.parse(
        await repository.rpc("ai_rfp_enqueue", {
          p_rfp_id: z.uuid().parse((await context.params).id),
          p_section_key: input.sectionKey ?? null,
          p_idempotency_key: crypto.randomUUID(),
        }),
      );
      await aiWorker().runOne(identity.user.organizationId, job.id);
      const completed = await service.job(job.id),
        result = completed.results.find((r) => r.type === "RFP_GENERATION");
      if (!result || completed.status !== "COMPLETED")
        throw new AppError(
          "AI_PROCESSING_FAILED",
          "AI drafting is unavailable. Continue editing manually or retry from the AI queue.",
          503,
        );
      return {
        sections: z
          .array(rfpSectionSchema.omit({ richText: true, aiGenerated: true }))
          .parse(result.data.sections),
        generatedByAi: true,
      };
    },
    { mutation: true },
  )(request);
}
