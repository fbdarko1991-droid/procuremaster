import { z } from "zod";

export const documentIdSchema = z.uuid();
export const DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
export const documentEntitySchema = z.enum([
  "WORKSPACE",
  "PROCUREMENT_REQUEST",
  "RFP",
  "COMPLIANCE_DOCUMENT",
]);
export const documentMimeSchema = z.enum([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
]);
export const documentUploadSchema = z.strictObject({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .refine(
      (value) => !/[\x00-\x1f\x7f/\\]/.test(value),
      "Use a filename without control characters or path separators.",
    ),
  mimeType: documentMimeSchema,
  fileSizeBytes: z.number().int().min(1).max(DOCUMENT_MAX_BYTES),
  documentId: documentIdSchema.optional(),
  entityType: documentEntitySchema.optional(),
  entityId: documentIdSchema.optional(),
});
export const documentListSchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).default(""),
  entityType: documentEntitySchema.optional(),
  entityId: documentIdSchema.optional(),
});
export const completionSchema = z.strictObject({
  reservationId: documentIdSchema,
});
export const documentContentSchema = z.strictObject({
  versionId: documentIdSchema.optional(),
  disposition: z.enum(["view", "download"]).default("view"),
});
export type DocumentUploadInput = z.infer<typeof documentUploadSchema>;
export type DocumentListInput = z.infer<typeof documentListSchema>;
