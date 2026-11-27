import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { vendorUploadSchema } from "@/schemas/vendor";
import { documentListSchema, documentIdSchema } from "@/schemas/documents";
import {
  mapDocument,
  mapVersion,
  mapStoredVersion,
  mapUploadReservation,
} from "@/repositories/document-repository";
import type { VendorRepository } from "@/repositories/vendor-repository";
import type { DocumentStorage } from "@/services/document-service";
export class VendorDocumentService {
  constructor(
    private readonly repository: VendorRepository,
    private readonly storage: DocumentStorage,
  ) {}
  async list(input: unknown) {
    const query = documentListSchema.parse(input);
    const result = z
      .object({ items: z.array(z.unknown()), total: z.number() })
      .parse(
        await this.repository.rpc("vendor_document_list", {
          p_page: query.page,
          p_page_size: query.pageSize,
          p_search: query.search,
        }),
      );
    return { items: result.items.map(mapDocument), total: result.total };
  }
  async reserve(input: unknown) {
    const data = vendorUploadSchema.parse(input);
    const r = mapUploadReservation(
      await this.repository.rpc("vendor_document_reserve_upload", {
        p_file_name: data.fileName,
        p_mime_type: data.mimeType,
        p_file_size_bytes: data.fileSizeBytes,
        p_document_id: data.documentId ?? null,
      }),
    );
    try {
      return {
        reservationId: r.id,
        uploadUrl: await this.storage.signedUpload(r),
        expiresAt: r.expiresAt,
      };
    } catch (error) {
      await this.repository
        .rpc("vendor_document_cancel_upload", { p_reservation_id: r.id })
        .catch(() => undefined);
      throw error;
    }
  }
  private async reservation(id: string) {
    return mapUploadReservation(
      await this.repository.rpc("vendor_document_upload_reservation", {
        p_reservation_id: documentIdSchema.parse(id),
      }),
    );
  }
  async complete(id: string) {
    const r = await this.reservation(id);
    if (r.status !== "COMPLETED") {
      if (Date.parse(r.expiresAt) <= Date.now())
        throw new AppError(
          "CONFLICT",
          "This upload expired. Choose the file again.",
          409,
        );
      try {
        await this.storage.validate(r);
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 400) {
          await this.repository.rpc("vendor_document_cancel_upload", {
            p_reservation_id: id,
          });
          await this.storage.remove(r).catch(() => undefined);
        }
        throw error;
      }
    }
    return mapDocument(
      await this.repository.rpc("vendor_document_complete_upload", {
        p_reservation_id: id,
      }),
    );
  }
  async cancel(id: string) {
    const r = await this.reservation(id);
    await this.repository.rpc("vendor_document_cancel_upload", {
      p_reservation_id: id,
    });
    await this.storage.remove(r);
    return { cancelled: true };
  }
  async versions(id: string) {
    return z
      .array(z.unknown())
      .parse(
        await this.repository.rpc("vendor_document_versions_list", {
          p_document_id: documentIdSchema.parse(id),
        }),
      )
      .map(mapVersion);
  }
  async content(
    id: string,
    versionId: string | undefined,
    action: "VIEW" | "DOWNLOAD",
  ) {
    const version = mapStoredVersion(
      await this.repository.rpc("vendor_document_access", {
        p_document_id: documentIdSchema.parse(id),
        p_version_id: versionId ? documentIdSchema.parse(versionId) : null,
        p_action: action,
      }),
    );
    return { version, blob: await this.storage.content(version) };
  }
  async rfpDocuments(invitationId: string) {
    const result = z
      .object({ items: z.array(z.unknown()), total: z.number() })
      .parse(
        await this.repository.rpc("vendor_rfp_documents", {
          p_invitation_id: documentIdSchema.parse(invitationId),
        }),
      );
    return { items: result.items.map(mapDocument), total: result.total };
  }
  async rfpContent(
    invitationId: string,
    documentId: string,
    versionId: string | undefined,
    action: "VIEW" | "DOWNLOAD",
  ) {
    if (!versionId)
      throw new AppError(
        "VALIDATION_ERROR",
        "Choose a published attachment version.",
        400,
      );
    const version = mapStoredVersion(
      await this.repository.rpc("vendor_rfp_document_access", {
        p_invitation_id: documentIdSchema.parse(invitationId),
        p_document_id: documentIdSchema.parse(documentId),
        p_version_id: documentIdSchema.parse(versionId),
        p_action: action,
      }),
    );
    return { version, blob: await this.storage.content(version) };
  }
}
