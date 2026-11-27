import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import type {
  DocumentSummary,
  DocumentVersion,
  StoredDocumentVersion,
  UploadReservation,
} from "@/types/documents";
import type {
  DocumentListInput,
  DocumentUploadInput,
} from "@/schemas/documents";

const versionRow = z.object({
  id: z.uuid(),
  document_id: z.uuid(),
  file_name: z.string(),
  mime_type: z.string(),
  file_size_bytes: z.number(),
  version_number: z.number(),
  uploaded_by: z.uuid().nullable().optional(),
  uploaded_by_vendor_contact_id: z.uuid().nullable().optional(),
  uploaded_at: z.string(),
});
const storedRow = versionRow.extend({
  storage_bucket: z.string(),
  storage_path: z.string(),
  sha256: z.string(),
});
const documentRow = z.object({
  id: z.uuid(),
  code: z.string(),
  organization_id: z.uuid(),
  entity_type: z.string(),
  entity_id: z.uuid(),
  document_type: z.string(),
  file_name: z.string(),
  file_extension: z.string(),
  mime_type: z.string(),
  file_size_bytes: z.number(),
  version_number: z.number(),
  uploaded_by: z.uuid().nullable().optional(),
  uploaded_by_vendor_contact_id: z.uuid().nullable().optional(),
  version_id: z.uuid().optional(),
  uploaded_at: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
export function mapVersion(input: unknown): DocumentVersion {
  const row = versionRow.parse(input);
  return {
    id: row.id,
    documentId: row.document_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSizeBytes: row.file_size_bytes,
    versionNumber: row.version_number,
    uploadedBy: row.uploaded_by ?? row.uploaded_by_vendor_contact_id ?? "",
    uploadedAt: row.uploaded_at,
  };
}
export function mapDocument(input: unknown): DocumentSummary {
  const row = documentRow.parse(input);
  return {
    id: row.id,
    code: row.code,
    organizationId: row.organization_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    documentType: row.document_type,
    fileName: row.file_name,
    fileExtension: row.file_extension,
    mimeType: row.mime_type,
    fileSizeBytes: row.file_size_bytes,
    versionNumber: row.version_number,
    uploadedBy: row.uploaded_by ?? row.uploaded_by_vendor_contact_id ?? "",
    ...(row.version_id ? { versionId: row.version_id } : {}),
    uploadedAt: row.uploaded_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
export function mapStoredVersion(input: unknown): StoredDocumentVersion {
  const row = storedRow.parse(input);
  return {
    ...mapVersion(row),
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    sha256: row.sha256,
  };
}
export function mapUploadReservation(input: unknown): UploadReservation {
  const row = z
    .object({
      id: z.uuid(),
      document_id: z.uuid(),
      organization_id: z.uuid(),
      storage_bucket: z.string(),
      storage_path: z.string(),
      file_name: z.string(),
      mime_type: z.string(),
      file_size_bytes: z.number(),
      expires_at: z.string(),
      status: z.string(),
    })
    .parse(input);
  return {
    id: row.id,
    documentId: row.document_id,
    organizationId: row.organization_id,
    storageBucket: row.storage_bucket,
    storagePath: row.storage_path,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSizeBytes: row.file_size_bytes,
    expiresAt: row.expires_at,
    status: row.status,
  };
}
export class DocumentRepository {
  constructor(private readonly client: SupabaseClient) {}
  private async rpc(
    name: string,
    args?: Record<string, unknown>,
  ): Promise<unknown> {
    const { data, error } = await this.client.rpc(name, args);
    if (error) {
      if (error.code === "42501")
        throw new AppError(
          "FORBIDDEN",
          "You do not have permission to access this document.",
          403,
        );
      if (error.code === "P0002")
        throw new AppError(
          "NOT_FOUND",
          "This document or upload is unavailable.",
          404,
        );
      if (["23505", "P0001", "55000"].includes(error.code))
        throw new AppError(
          "CONFLICT",
          "This upload cannot be completed. Refresh and try again.",
          409,
        );
      if (["22023", "23514"].includes(error.code))
        throw new AppError(
          "VALIDATION_ERROR",
          "Check the document information and try again.",
          400,
        );
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "Documents are temporarily unavailable. Please try again.",
        503,
      );
    }
    return data;
  }
  async list(input: DocumentListInput) {
    const result = z
      .object({ items: z.array(documentRow), total: z.number() })
      .parse(
        await this.rpc("document_list", {
          p_page: input.page,
          p_page_size: input.pageSize,
          p_search: input.search,
          p_entity_type: input.entityType ?? null,
          p_entity_id: input.entityId ?? null,
        }),
      );
    return { items: result.items.map(mapDocument), total: result.total };
  }
  async versions(id: string) {
    return z
      .array(versionRow)
      .parse(await this.rpc("document_versions_list", { p_document_id: id }))
      .map(mapVersion);
  }
  async reserve(input: DocumentUploadInput): Promise<UploadReservation> {
    return this.mapReservation(
      await this.rpc("document_reserve_upload", {
        p_file_name: input.fileName,
        p_mime_type: input.mimeType,
        p_file_size_bytes: input.fileSizeBytes,
        p_document_id: input.documentId ?? null,
        p_entity_type: input.entityType ?? "WORKSPACE",
        p_entity_id: input.entityId ?? null,
      }),
    );
  }
  async reservation(id: string): Promise<UploadReservation> {
    return this.mapReservation(
      await this.rpc("document_upload_reservation", { p_reservation_id: id }),
    );
  }
  private mapReservation(input: unknown): UploadReservation {
    const row = z
      .object({
        id: z.uuid(),
        document_id: z.uuid(),
        organization_id: z.uuid(),
        storage_bucket: z.string(),
        storage_path: z.string(),
        file_name: z.string(),
        mime_type: z.string(),
        file_size_bytes: z.number(),
        expires_at: z.string(),
        status: z.string(),
      })
      .parse(input);
    return {
      id: row.id,
      documentId: row.document_id,
      organizationId: row.organization_id,
      storageBucket: row.storage_bucket,
      storagePath: row.storage_path,
      fileName: row.file_name,
      mimeType: row.mime_type,
      fileSizeBytes: row.file_size_bytes,
      expiresAt: row.expires_at,
      status: row.status,
    };
  }
  async complete(id: string) {
    return mapDocument(
      await this.rpc("document_complete_upload", { p_reservation_id: id }),
    );
  }
  async cancel(id: string) {
    await this.rpc("document_cancel_upload", { p_reservation_id: id });
  }
  async access(
    id: string,
    versionId: string | undefined,
    action: "VIEW" | "DOWNLOAD",
  ): Promise<StoredDocumentVersion> {
    const row = storedRow.parse(
      await this.rpc("document_access", {
        p_document_id: id,
        p_version_id: versionId ?? null,
        p_action: action,
      }),
    );
    return {
      ...mapVersion(row),
      storageBucket: row.storage_bucket,
      storagePath: row.storage_path,
      sha256: row.sha256,
    };
  }
}
