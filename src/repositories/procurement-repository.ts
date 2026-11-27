import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { rfpSectionSchema, criterionSchema } from "@/schemas/procurement";

const uuid = z.uuid();
const nullableText = z.string().nullable();
export const departmentResult = z.object({
  id: uuid,
  code: z.string(),
  name: z.string(),
  description: nullableText,
  status: z.enum(["ACTIVE", "INACTIVE"]),
  headUserId: uuid.nullable(),
});
export const procurementResult = z.object({
  id: uuid,
  code: z.string(),
  title: z.string(),
  description: z.string(),
  descriptionRichText: nullableText,
  businessJustification: z.string(),
  estimatedBudget: nullableText,
  requiredDeliveryDate: nullableText,
  departmentId: uuid.nullable(),
  departmentName: nullableText,
  ownerId: uuid,
  ownerName: z.string(),
  reviewStatus: z.enum([
    "DRAFT",
    "SUBMITTED",
    "UNDER_REVIEW",
    "CLARIFICATION_REQUIRED",
    "APPROVED",
    "REJECTED",
    "ARCHIVED",
  ]),
  status: z.string(),
  stage: z.string(),
  revision: z.number().int(),
  wizardStep: z.number().int(),
  requirements: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  submittedAt: nullableText,
});
const eventResult = z.object({
  id: uuid,
  type: z.string(),
  description: z.string(),
  actorName: z.string(),
  createdAt: z.string(),
});
const amendmentResult = z.object({
  id: uuid,
  number: z.number(),
  reason: z.string(),
  summary: z.string(),
  status: z.enum(["PENDING", "APPROVED", "REJECTED", "CANCELLED"]),
  createdAt: z.string(),
  decisionComment: nullableText,
  changes: z.record(z.string(), z.unknown()).optional(),
});
export const procurementDetailResult = procurementResult.extend({
  timeline: z.array(eventResult),
  amendments: z.array(amendmentResult),
  criteria: z.array(criterionSchema),
  rfpId: uuid.nullable(),
});
export const rfpResult = z.object({
  id: uuid,
  code: z.string(),
  procurementRequestId: uuid,
  procurementCode: z.string(),
  title: z.string(),
  status: z.enum(["DRAFT", "UNDER_REVIEW", "PUBLISHED", "CLOSED", "CANCELLED"]),
  submissionDeadline: nullableText,
  revision: z.number().int(),
  versionNumber: z.number().int(),
  generatedByAi: z.boolean(),
  sections: z.array(rfpSectionSchema),
  criteria: z.array(criterionSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const rfpVersionResult = z.object({
  id: uuid,
  versionNumber: z.number(),
  title: z.string(),
  sections: z.array(rfpSectionSchema),
  criteria: z.array(criterionSchema),
  submissionDeadline: nullableText,
  generatedByAi: z.boolean(),
  changeSummary: z.string(),
  authorName: z.string(),
  createdAt: z.string(),
});
export const rfpDetailResult = rfpResult.extend({
  versions: z.array(rfpVersionResult),
});
export const notificationResult = z.object({
  id: uuid,
  title: z.string(),
  message: z.string(),
  href: z.string().startsWith("/"),
  createdAt: z.string(),
  readAt: nullableText,
});
export const dashboardResult = z.object({
  requestCounts: z.record(z.string(), z.number()),
  rfpCounts: z.record(z.string(), z.number()),
  recentRequests: z.array(procurementResult),
  recentRfps: z.array(rfpResult),
  unreadNotifications: z.number(),
});

export class ProcurementRepository {
  constructor(private readonly client: SupabaseClient) {}
  async call<T>(
    operation: string,
    payload: Record<string, unknown>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const { data, error } = await this.client.rpc("procurement_dispatch", {
      p_operation: operation,
      p_payload: payload,
    });
    if (error) {
      if (error.code === "42501")
        throw new AppError(
          "FORBIDDEN",
          "You do not have permission to access this record or perform this action.",
          403,
        );
      if (["40001", "PT409", "23505", "P0001", "55000"].includes(error.code))
        throw new AppError(
          "CONFLICT",
          "This record changed or the action is no longer available. Reload before trying again.",
          409,
        );
      if (error.code === "P0002")
        throw new AppError("NOT_FOUND", "This record is unavailable.", 404);
      if (
        ["22023", "23514", "22P02", "22007", "22008", "22003"].includes(
          error.code,
        )
      )
        throw new AppError(
          "VALIDATION_ERROR",
          "Check the required fields, amounts, dates and evaluation weights.",
          400,
        );
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "Procurement services are temporarily unavailable. Please try again.",
        503,
      );
    }
    const result = schema.safeParse(data);
    if (!result.success)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "The record could not be loaded safely. Please refresh and try again.",
        503,
      );
    return result.data;
  }
}
