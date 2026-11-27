import { z } from "zod";
import { passwordSchema } from "@/schemas/identity";
import { documentUploadSchema } from "@/schemas/documents";
import { paginationSchema } from "@/schemas/procurement";
const field = (max = 255) => z.string().trim().max(max);
const nullableOptional = field().optional();
const companyFields = {
  legalName: field().min(1),
  displayName: nullableOptional,
  website: z
    .union([
      z.literal(""),
      z
        .url()
        .refine((value) =>
          ["https:", "http:"].includes(new URL(value).protocol),
        ),
    ])
    .optional(),
  taxId: field(100).optional(),
  country: field(100).optional(),
  state: field(100).optional(),
  city: field(100).optional(),
  address: field(10000).optional(),
};
export const vendorStatusSchema = z.enum([
  "INVITED",
  "ACTIVE",
  "SUSPENDED",
  "BLACKLISTED",
  "ARCHIVED",
]);
export const vendorCreateSchema = z.strictObject({
  ...companyFields,
  idempotencyKey: z.uuid(),
});
export const vendorSaveSchema = z.strictObject({
  ...companyFields,
  expectedRevision: z.number().int().positive(),
  status: vendorStatusSchema.optional(),
});
export const vendorListSchema = paginationSchema.extend({
  search: field(200).default(""),
  status: vendorStatusSchema.optional(),
});
export const vendorContactInviteSchema = z.strictObject({
  email: z.email().trim().toLowerCase().max(255),
  firstName: field(100).min(1),
  lastName: field(100).min(1),
  phoneNumber: field(50).optional(),
  title: field(255).optional(),
  isPrimaryContact: z.boolean().default(false),
});
export const vendorRfpInviteSchema = z.strictObject({ rfpId: z.uuid() });
export const vendorProfileSchema = z.strictObject({
  ...companyFields,
  expectedRevision: z.number().int().positive(),
  country: field(100).min(1),
  city: field(100).min(1),
  address: field(10000).min(1),
  firstName: field(100).min(1),
  lastName: field(100).min(1),
  phoneNumber: field(50).optional(),
  title: field().optional(),
});
export const vendorInvitationListSchema = paginationSchema.extend({
  search: field(200).default(""),
  status: field(50).optional(),
});
export const vendorPasswordSchema = z
  .strictObject({
    password: passwordSchema,
    confirmPassword: z.string().max(72),
  })
  .refine((v) => v.password === v.confirmPassword, "Passwords must match.");
export const vendorConfirmSchema = z
  .strictObject({
    accessToken: z.string().min(1).max(8192).optional(),
    refreshToken: z.string().min(1).max(8192).optional(),
    code: z.string().min(1).max(2048).optional(),
    flowId: z
      .string()
      .regex(/^[a-f0-9]{32}$/i)
      .optional(),
    tokenHash: z.string().min(20).max(512).optional(),
    type: z.enum(["invite", "recovery"]).optional(),
    invitationToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{40,100}$/)
      .optional(),
  })
  .refine(
    (v) =>
      !!(v.accessToken && v.refreshToken) ||
      !!v.code ||
      !!(v.tokenHash && v.type),
    "A valid confirmation is required.",
  )
  .refine(
    (v) =>
      Number(!!v.code) +
        Number(!!v.tokenHash) +
        Number(!!(v.accessToken || v.refreshToken)) ===
      1,
    "Use exactly one confirmation mechanism.",
  );
export const vendorUploadSchema = documentUploadSchema
  .pick({
    fileName: true,
    mimeType: true,
    fileSizeBytes: true,
    documentId: true,
  })
  .refine(
    (v) => !["image/png", "image/jpeg"].includes(v.mimeType),
    "Use PDF, DOCX or XLSX.",
  );
