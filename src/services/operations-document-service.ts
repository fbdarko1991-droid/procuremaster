import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { operationsUploadSchema } from "@/schemas/operations";
import { documentListSchema } from "@/schemas/documents";
import {
  mapDocument,
  mapVersion,
  mapStoredVersion,
  mapUploadReservation,
} from "@/repositories/document-repository";
import type { OperationsRepository } from "@/repositories/operations-repository";
import type { DocumentStorage } from "@/services/document-service";
export type OperationsEntity = "CONTRACT" | "PURCHASE_ORDER" | "INVOICE";
export class OperationsDocumentService {
  private readonly entityId: string;
  constructor(
    private readonly repository: OperationsRepository,
    private readonly storage: DocumentStorage,
    private readonly entityType: OperationsEntity,
    id: string,
  ) {
    this.entityId = z.uuid().parse(id);
  }
  private scope() {
    return { p_entity_type: this.entityType, p_entity_id: this.entityId };
  }
  async list(input: unknown) {
    const q = documentListSchema.parse(input),
      r = z
        .object({ items: z.array(z.unknown()), total: z.number() })
        .parse(
          await this.repository.rpc("operations_document_list", {
            ...this.scope(),
            p_page: q.page,
            p_page_size: q.pageSize,
            p_search: q.search,
          }),
        );
    return { items: r.items.map(mapDocument), total: r.total };
  }
  async reserve(input: unknown) {
    const data = operationsUploadSchema.parse(input);
    const allowed =
      this.entityType === "CONTRACT"
        ? [
            "application/pdf",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          ]
        : [
            "application/pdf",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          ];
    if (!allowed.includes(data.mimeType))
      throw new AppError(
        "VALIDATION_ERROR",
        "Choose a supported document format for this record.",
        400,
      );
    const r = mapUploadReservation(
      await this.repository.rpc("operations_document_reserve_upload", {
        ...this.scope(),
        p_file_name: data.fileName,
        p_mime_type: data.mimeType,
        p_file_size_bytes: data.fileSizeBytes,
        p_document_id: data.documentId ?? null,
        p_document_type: data.documentType ?? null,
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
        .rpc("operations_document_cancel_upload", { p_reservation_id: r.id })
        .catch(() => undefined);
      throw error;
    }
  }
  private async reservation(id: string) {
    return mapUploadReservation(
      await this.repository.rpc("operations_document_upload_reservation", {
        p_reservation_id: z.uuid().parse(id),
      }),
    );
  }
  async complete(id: string) {
    const r = await this.reservation(id);
    if (r.status !== "COMPLETED") {
      if (Date.parse(r.expiresAt) <= Date.now())
        throw new AppError(
          "CONFLICT",
          "This upload expired. Select the file again.",
          409,
        );
      try {
        await this.storage.validate(r);
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 400) {
          await this.repository.rpc("operations_document_cancel_upload", {
            p_reservation_id: r.id,
          });
          await this.storage.remove(r).catch(() => undefined);
        }
        throw error;
      }
    }
    return mapDocument(
      await this.repository.rpc("operations_document_complete_upload", {
        p_reservation_id: r.id,
      }),
    );
  }
  async cancel(id: string) {
    const r = await this.reservation(id);
    await this.repository.rpc("operations_document_cancel_upload", {
      p_reservation_id: r.id,
    });
    await this.storage.remove(r);
    return { cancelled: true };
  }
  async versions(id: string) {
    return z
      .array(z.unknown())
      .parse(
        await this.repository.rpc("operations_document_versions_list", {
          ...this.scope(),
          p_document_id: z.uuid().parse(id),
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
      await this.repository.rpc("operations_document_access", {
        ...this.scope(),
        p_document_id: z.uuid().parse(id),
        p_version_id: versionId ? z.uuid().parse(versionId) : null,
        p_action: action,
      }),
    );
    return { version, blob: await this.storage.content(version) };
  }
}
