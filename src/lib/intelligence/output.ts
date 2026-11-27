import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  aiOutputSchema,
  extractionDataSchema,
  complianceDataSchema,
  scoringDataSchema,
  recommendationDataSchema,
  comparisonDataSchema,
  renewalRecommendationDataSchema,
} from "@/schemas/intelligence";
import { rfpSectionSchema } from "@/schemas/procurement";
import type { AiJobType } from "@/types/intelligence";
export interface AiOutputContext {
  documents: { documentId: string; versionId: string }[];
  blocks?: Record<string, string>;
  proposalIds?: string[];
  criterionIds?: string[];
  proposalDocuments?: Record<string, string[]>;
  humanReview?: boolean;
}
export const aiDataSchemas = {
  DOCUMENT_EXTRACTION: extractionDataSchema,
  CONTRACT_EXTRACTION: extractionDataSchema,
  COMPLIANCE_REVIEW: complianceDataSchema,
  VENDOR_SCORING: scoringDataSchema,
  VENDOR_RECOMMENDATION: recommendationDataSchema,
  COMPARISON_REPORT: comparisonDataSchema,
  RENEWAL_RECOMMENDATION: renewalRecommendationDataSchema,
  RFP_GENERATION: z.strictObject({
    sections: z
      .array(rfpSectionSchema.omit({ richText: true, aiGenerated: true }))
      .min(1)
      .max(9),
  }),
};
const invalid = () =>
  new AppError(
    "AI_PROCESSING_FAILED",
    "The AI response could not be validated. Review the source documents or retry processing.",
    503,
  );
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
export function validateAiOutput(
  type: AiJobType,
  input: unknown,
  context: AiOutputContext,
) {
  try {
    const parsed = aiOutputSchema.parse(input),
      data = aiDataSchemas[type].parse(parsed.data) as Record<string, unknown>;
    const allowed = new Set(
      context.documents.map((d) => `${d.documentId}|${d.versionId}`),
    );
    const walk = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(walk);
      if (!value || typeof value !== "object") return value;
      const object = value as Record<string, unknown>;
      if (
        typeof object.documentId === "string" &&
        typeof object.versionId === "string"
      ) {
        if (!allowed.has(`${object.documentId}|${object.versionId}`))
          throw invalid();
        const quote =
            typeof object.quote === "string" ? normalize(object.quote) : "",
          block = context.blocks?.[`${object.versionId}|${object.locator}`];
        return {
          ...object,
          verified: context.humanReview
            ? object.verified === true
            : !!(quote && block && normalize(block).includes(quote)),
        };
      }
      return Object.fromEntries(
        Object.entries(object).map(([key, v]) => [key, walk(v)]),
      );
    };
    const safe = walk(data) as Record<string, unknown>;
    if (type === "VENDOR_SCORING") {
      const vendors = scoringDataSchema.parse(safe).vendors,
        ids = vendors.map((v) => v.proposalId);
      if (
        new Set(ids).size !== ids.length ||
        !context.proposalIds?.length ||
        context.proposalIds.length !== ids.length ||
        context.proposalIds.some((id) => !ids.includes(id))
      )
        throw invalid();
      for (const vendor of vendors) {
        const criteria = vendor.components.map((v) => v.criterionId);
        if (
          new Set(criteria).size !== criteria.length ||
          !context.criterionIds?.length ||
          criteria.length !== context.criterionIds.length ||
          context.criterionIds.some((id) => !criteria.includes(id))
        )
          throw invalid();
        const own = context.proposalDocuments?.[vendor.proposalId];
        if (
          own &&
          vendor.components.some((c) =>
            c.sources.some((s) => !own.includes(s.versionId)),
          )
        )
          throw invalid();
      }
    }
    if (
      type === "VENDOR_RECOMMENDATION" &&
      !context.proposalIds?.includes(
        recommendationDataSchema.parse(safe).recommendedProposalId,
      )
    )
      throw invalid();
    return { ...parsed, data: safe };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw invalid();
  }
}
