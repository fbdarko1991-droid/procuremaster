import "server-only";
import { z } from "zod";
import * as s from "@/schemas/intelligence";
import * as r from "@/repositories/intelligence-repository";
import { paged } from "@/repositories/vendor-repository";
import { validateAiOutput } from "@/lib/intelligence/output";
export class IntelligenceService {
  constructor(private readonly repository: r.IntelligenceRepository) {}
  jobs(input: unknown) {
    return this.repository.intelligence(
      "jobs.list",
      s.aiJobListSchema.parse(input),
      paged(r.aiJobResult),
    );
  }
  job(id: string) {
    return this.repository.intelligence(
      "jobs.get",
      { id: z.uuid().parse(id) },
      r.aiJobDetailResult,
    );
  }
  enqueue(input: unknown) {
    return this.repository.intelligence(
      "jobs.enqueue",
      s.aiEnqueueSchema.parse(input),
      r.aiJobDetailResult,
    );
  }
  retry(id: string, input: unknown) {
    return this.repository.intelligence(
      "jobs.retry",
      { ...s.aiRetrySchema.parse(input), id: z.uuid().parse(id) },
      r.aiJobDetailResult,
    );
  }
  cancel(id: string, input: unknown) {
    return this.repository.intelligence(
      "jobs.cancel",
      { ...s.aiCancelSchema.parse(input), id: z.uuid().parse(id) },
      r.aiJobDetailResult,
    );
  }
  async review(id: string, input: unknown) {
    const payload = s.aiReviewSchema.parse(input),
      result = await this.repository.intelligence(
        "results.get",
        { id: z.uuid().parse(id) },
        r.aiResult,
      );
    if (payload.action === "OVERRIDE") {
      const job = await this.job(result.jobId);
      const safe = validateAiOutput(
        result.type,
        {
          confidence: result.confidence,
          summary: payload.summary ?? result.summary,
          data: payload.data,
        },
        {
          ...job.reviewContext,
          documents: job.documents.map((d) => ({
            documentId: d.id,
            versionId: d.versionId,
          })),
          humanReview: true,
        },
      );
      payload.data = safe.data;
    }
    return this.repository.intelligence(
      "results.review",
      { ...payload, id },
      r.aiResult,
    );
  }
  evaluations(input: unknown) {
    return this.repository.intelligence(
      "evaluations.list",
      s.evaluationListSchema.parse(input),
      paged(r.evaluationSummaryResult),
    );
  }
  evaluation(id: string) {
    return this.repository.intelligence(
      "evaluations.get",
      { id: z.uuid().parse(id) },
      r.evaluationDetailResult,
    );
  }
  start(input: unknown) {
    return this.repository.intelligence(
      "evaluations.start",
      s.evaluationStartSchema.parse(input),
      r.evaluationDetailResult,
    );
  }
  override(id: string, input: unknown) {
    return this.repository.intelligence(
      "evaluations.override",
      { ...s.evaluationOverrideSchema.parse(input), id: z.uuid().parse(id) },
      r.evaluationDetailResult,
    );
  }
  report(id: string, input: unknown) {
    return this.repository.intelligence(
      "evaluations.report",
      { ...s.evaluationReportSchema.parse(input), id: z.uuid().parse(id) },
      r.evaluationDetailResult,
    );
  }
}
