import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  proposalUploadSchema,
  proposalDocumentListSchema,
} from "@/schemas/proposals";
import {
  mapDocument,
  mapVersion,
  mapStoredVersion,
  mapUploadReservation,
} from "@/repositories/document-repository";
import type { ProposalRepository } from "@/repositories/proposal-repository";
import type { DocumentStorage } from "@/services/document-service";
export class ProposalDocumentService {
  private readonly proposalId: string;
  private readonly clarificationId: string | null;
  constructor(
    private readonly repository: ProposalRepository,
    private readonly storage: DocumentStorage,
    proposalId: string,
    clarificationId?: string,
  ) {
    this.proposalId = z.uuid().parse(proposalId);
    this.clarificationId = clarificationId
      ? z.uuid().parse(clarificationId)
      : null;
  }
  private scope() {
    return {
      p_proposal_id: this.proposalId,
      p_clarification_id: this.clarificationId,
    };
  }
  async list(input: unknown) {
    const q = proposalDocumentListSchema.parse(input);
    const result = z
      .object({ items: z.array(z.unknown()), total: z.number() })
      .parse(
        await this.repository.documentRpc("proposal_document_list", {
          ...this.scope(),
          p_page: q.page,
          p_page_size: q.pageSize,
          p_search: q.search,
          p_role: q.role ?? null,
          p_version_id: q.versionId ?? null,
        }),
      );
    return { items: result.items.map(mapDocument), total: result.total };
  }
  async reserve(input: unknown) {
    const data = proposalUploadSchema.parse(input);
    const r = mapUploadReservation(
      await this.repository.documentRpc("proposal_document_reserve_upload", {
        ...this.scope(),
        p_file_name: data.fileName,
        p_mime_type: data.mimeType,
        p_file_size_bytes: data.fileSizeBytes,
        p_document_id: data.documentId ?? null,
        p_role: this.clarificationId ? "SUPPORTING" : data.role,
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
        .documentRpc("proposal_document_cancel_upload", {
          p_reservation_id: r.id,
        })
        .catch(() => undefined);
      throw error;
    }
  }
  private async reservation(id: string) {
    return mapUploadReservation(
      await this.repository.documentRpc(
        "proposal_document_upload_reservation",
        { p_reservation_id: z.uuid().parse(id) },
      ),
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
          await this.repository.documentRpc("proposal_document_cancel_upload", {
            p_reservation_id: r.id,
          });
          await this.storage.remove(r).catch(() => undefined);
        }
        throw error;
      }
    }
    return mapDocument(
      await this.repository.documentRpc("proposal_document_complete_upload", {
        p_reservation_id: r.id,
      }),
    );
  }
  async cancel(id: string) {
    const r = await this.reservation(id);
    await this.repository.documentRpc("proposal_document_cancel_upload", {
      p_reservation_id: r.id,
    });
    await this.storage.remove(r);
    return { cancelled: true };
  }
  async versions(id: string) {
    return z
      .array(z.unknown())
      .parse(
        await this.repository.documentRpc("proposal_document_versions_list", {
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
      await this.repository.documentRpc("proposal_document_access", {
        ...this.scope(),
        p_document_id: z.uuid().parse(id),
        p_version_id: versionId ? z.uuid().parse(versionId) : null,
        p_action: action,
      }),
    );
    return { version, blob: await this.storage.content(version) };
  }
}
