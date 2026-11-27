import "server-only";
import { AppError } from "@/lib/errors";
import {
  documentIdSchema,
  documentListSchema,
  documentUploadSchema,
} from "@/schemas/documents";
import type { DocumentRepository } from "@/repositories/document-repository";
import type { Identity } from "@/types/identity";
import type {
  StoredDocumentVersion,
  UploadReservation,
} from "@/types/documents";

export interface DocumentStorage {
  signedUpload(reservation: UploadReservation): Promise<string>;
  validate(reservation: UploadReservation): Promise<void>;
  remove(reservation: UploadReservation): Promise<void>;
  content(version: StoredDocumentVersion): Promise<Blob>;
}
export class DocumentService {
  constructor(
    private readonly identity: Identity,
    private readonly repository: DocumentRepository,
    private readonly storage: DocumentStorage,
  ) {}
  private guard(permission: string) {
    if (
      this.identity.user.status !== "ACTIVE" ||
      !this.identity.permissions.includes(permission)
    )
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to perform this document action.",
        403,
      );
  }
  private ownOrganization(reservation: UploadReservation) {
    if (reservation.organizationId !== this.identity.user.organizationId)
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to access this upload.",
        403,
      );
  }
  private hasParentAccess() {
    return (
      this.identity.user.status === "ACTIVE" &&
      this.identity.permissions.some((permission) =>
        [
          "procurements.read_own",
          "procurements.read_all",
          "rfps.read",
          "rfps.manage",
          "vendors.read",
          "vendors.manage",
        ].includes(permission),
      )
    );
  }
  async list(input: unknown) {
    const data = documentListSchema.parse(input);
    if (
      !data.entityType ||
      data.entityType === "WORKSPACE" ||
      !this.hasParentAccess()
    )
      this.guard("documents.read");
    if (data.entityType === "WORKSPACE") {
      if (data.entityId && data.entityId !== this.identity.user.organizationId)
        throw new AppError("FORBIDDEN", "This workspace is unavailable.", 403);
      data.entityId = this.identity.user.organizationId;
    }
    return this.repository.list(data);
  }
  async versions(id: string) {
    if (!this.hasParentAccess()) this.guard("documents.read");
    return this.repository.versions(documentIdSchema.parse(id));
  }
  async reserve(input: unknown) {
    const data = documentUploadSchema.parse(input);
    if (!data.entityType || data.entityType === "WORKSPACE")
      this.guard(data.documentId ? "documents.version" : "documents.upload");
    else
      this.guard(
        data.entityType === "RFP" ? "rfps.manage" : "procurements.edit_own",
      );
    // Parent-specific creation/version rights are checked against the actual parent in SQL.
    const reservation = await this.repository.reserve(data);
    this.ownOrganization(reservation);
    try {
      const uploadUrl = await this.storage.signedUpload(reservation);
      return {
        reservationId: reservation.id,
        uploadUrl,
        expiresAt: reservation.expiresAt,
      };
    } catch (error) {
      await this.repository.cancel(reservation.id).catch(() => undefined);
      throw error;
    }
  }
  async complete(id: string) {
    const reservation = await this.repository.reservation(
      documentIdSchema.parse(id),
    );
    this.ownOrganization(reservation);
    // The RPC rechecks the action-specific permission, owner and active status.
    if (reservation.status !== "COMPLETED") {
      if (Date.parse(reservation.expiresAt) <= Date.now())
        throw new AppError(
          "CONFLICT",
          "This upload has expired. Choose the file again.",
          409,
        );
      try {
        await this.storage.validate(reservation);
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 400) {
          await this.repository.cancel(id);
          await this.storage.remove(reservation).catch(() => undefined);
        }
        throw error;
      }
    }
    return this.repository.complete(id);
  }
  async cancel(id: string) {
    const reservation = await this.repository.reservation(
      documentIdSchema.parse(id),
    );
    this.ownOrganization(reservation);
    await this.repository.cancel(id);
    await this.storage.remove(reservation);
    return { cancelled: true };
  }
  async content(
    id: string,
    versionId: string | undefined,
    disposition: "view" | "download",
  ) {
    if (!this.hasParentAccess()) {
      this.guard("documents.read");
      if (disposition === "download") this.guard("documents.download");
    }
    const version = await this.repository.access(
      documentIdSchema.parse(id),
      versionId ? documentIdSchema.parse(versionId) : undefined,
      disposition === "download" ? "DOWNLOAD" : "VIEW",
    );
    return { version, blob: await this.storage.content(version) };
  }
}
