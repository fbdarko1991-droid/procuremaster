import "server-only";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { parseEnvironment, requireSecret } from "@/lib/env";
import { validateDocument } from "@/lib/documents/validate-document";
import { DOCUMENT_MAX_BYTES } from "@/schemas/documents";
import type { DocumentStorage } from "@/services/document-service";
import type {
  UploadReservation,
  StoredDocumentVersion,
} from "@/types/documents";

function privilegedStorage() {
  const config = parseEnvironment(process.env);
  return createClient(
    config.supabaseUrl,
    requireSecret(process.env, "SUPABASE_SERVICE_ROLE_KEY"),
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
function unavailable() {
  return new AppError(
    "INTERNAL_SERVER_ERROR",
    "File storage is temporarily unavailable. Please try again.",
    503,
  );
}

/** Used only after session RPCs authorize the exact reservation or logged version. */
export function documentStorage(
  validationRpc:
    | "document_validate_upload"
    | "communication_attachment_validate" = "document_validate_upload",
): DocumentStorage {
  return {
    async signedUpload(reservation: UploadReservation) {
      const { data, error } = await privilegedStorage()
        .storage.from(reservation.storageBucket)
        .createSignedUploadUrl(reservation.storagePath, { upsert: false });
      if (error || !data?.signedUrl) throw unavailable();
      return data.signedUrl;
    },
    async validate(reservation: UploadReservation) {
      const admin = privilegedStorage();
      const { data, error } = await admin.storage
        .from(reservation.storageBucket)
        .download(reservation.storagePath);
      if (error || !data)
        throw new AppError(
          "CONFLICT",
          "The file transfer is incomplete. Retry the upload before saving.",
          409,
        );
      if (
        data.size !== reservation.fileSizeBytes ||
        data.size > DOCUMENT_MAX_BYTES
      )
        throw new AppError(
          "VALIDATION_ERROR",
          "The uploaded file size does not match. Choose the file again.",
          400,
        );
      const validated = await validateDocument(
        new Uint8Array(await data.arrayBuffer()),
        {
          fileName: reservation.fileName,
          mimeType: reservation.mimeType,
          fileSizeBytes: reservation.fileSizeBytes,
        },
      );
      const validation = await admin.rpc(validationRpc, {
        p_reservation_id: reservation.id,
        p_sha256: validated.sha256,
      });
      if (validation.error) throw unavailable();
    },
    async remove(reservation: UploadReservation) {
      // Caller first cancels through the session RPC, which refuses published versions.
      const { error } = await privilegedStorage()
        .storage.from(reservation.storageBucket)
        .remove([reservation.storagePath]);
      if (error) throw unavailable();
    },
    async content(version: StoredDocumentVersion) {
      // No caller Storage SELECT: that would also permit reusable signed read URLs.
      const { data, error } = await privilegedStorage()
        .storage.from(version.storageBucket)
        .download(version.storagePath);
      if (error || !data) throw unavailable();
      return data;
    },
  };
}
