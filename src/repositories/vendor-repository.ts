import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { vendorStatusSchema } from "@/schemas/vendor";
import { rfpSectionSchema, criterionSchema } from "@/schemas/procurement";

const id = z.uuid(),
  str = z.string(),
  nullable = str.nullable();
const optionalProfileText = str.nullable().transform((value) => value ?? "");
export const companyResult = z.object({
  id,
  code: str,
  legalName: str,
  displayName: optionalProfileText,
  website: optionalProfileText,
  taxId: optionalProfileText,
  country: optionalProfileText,
  state: optionalProfileText,
  city: optionalProfileText,
  address: optionalProfileText,
  status: vendorStatusSchema,
  onboardingDate: nullable,
  revision: z.number().int(),
  completionPercent: z.number(),
});
export const contactResult = z.object({
  id,
  vendorId: id,
  email: z.email(),
  firstName: str,
  lastName: str,
  phoneNumber: optionalProfileText,
  title: optionalProfileText,
  isPrimaryContact: z.boolean(),
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "DISABLED"]),
});
export const vendorIdentityResult = z.object({
  company: companyResult,
  contact: contactResult,
  onboardingComplete: z.boolean(),
});
export const vendorRecordResult = companyResult.extend({
  contacts: z.array(contactResult),
  history: z.array(
    z.object({ id, description: str, actorName: str, createdAt: str }),
  ),
});
export const invitationResult = z.object({
  id,
  rfpId: id,
  rfpCode: str,
  rfpTitle: str,
  status: str,
  submissionDeadline: nullable,
  invitedAt: str,
  viewedAt: nullable,
  respondedAt: nullable,
});
export const vendorRfpResult = z.object({
  id,
  code: str,
  title: str,
  status: str,
  submissionDeadline: nullable,
  sections: z.array(rfpSectionSchema),
  criteria: z.array(criterionSchema),
  publishedAt: str,
  versionNumber: z.number().int(),
  invitationId: id,
});
export const vendorDashboardResult = z.object({
  activeInvitations: z.number(),
  complianceDocuments: z.number(),
  onboardingComplete: z.boolean(),
  recentInvitations: z.array(invitationResult),
});
export const activationResult = z.object({
  companyName: str,
  email: z.email(),
  firstName: str,
  lastName: str,
});
export const okResult = z.object({ ok: z.literal(true) });
export const paged = <T>(schema: z.ZodType<T>) =>
  z.object({ items: z.array(schema), total: z.number().int().nonnegative() });

export class VendorRepository {
  constructor(private readonly client: SupabaseClient) {}
  async rpc(name: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await this.client.rpc(name, args);
    if (error) {
      if (error.code === "42501")
        throw new AppError(
          "FORBIDDEN",
          "You do not have permission to access this vendor resource.",
          403,
        );
      if (["40001", "PT409", "23505", "P0001", "55000"].includes(error.code))
        throw new AppError(
          "CONFLICT",
          "This record changed or the invitation is no longer available. Refresh and try again.",
          409,
        );
      if (error.code === "P0002")
        throw new AppError(
          "NOT_FOUND",
          "This vendor resource is unavailable.",
          404,
        );
      if (["22023", "23514", "22P02", "22007"].includes(error.code))
        throw new AppError(
          "VALIDATION_ERROR",
          "Check the vendor information or request a fresh invitation.",
          400,
        );
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "The vendor service is temporarily unavailable. Please try again.",
        503,
      );
    }
    return data;
  }
  async call<T>(
    operation: string,
    payload: Record<string, unknown>,
    schema: z.ZodType<T>,
    admin = false,
  ): Promise<T> {
    const value = await this.rpc(
      admin ? "vendor_admin_dispatch" : "vendor_dispatch",
      { p_operation: operation, p_payload: payload },
    );
    const parsed = schema.safeParse(value);
    if (!parsed.success)
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "This vendor record could not be loaded safely. Please refresh.",
        503,
      );
    return parsed.data;
  }
  context() {
    return this.call("context", {}, vendorIdentityResult.nullable());
  }
}
