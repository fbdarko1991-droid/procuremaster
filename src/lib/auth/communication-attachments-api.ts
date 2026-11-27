import "server-only";
import { z } from "zod";
import { apiHandler } from "@/lib/auth/api-handler";
import {
  communicationRepository,
  type CommunicationContext,
} from "@/lib/auth/communication-api";
import { readJson } from "@/lib/auth/request-security";
import { documentContentResponse } from "@/lib/documents/content-response";
import { AppError } from "@/lib/errors";
import { documentStorage } from "@/lib/supabase/document-storage";
import {
  mapDocument,
  mapStoredVersion,
  mapUploadReservation,
} from "@/repositories/document-repository";
import { threadAttachmentUploadSchema } from "@/schemas/communication";
import { completionSchema } from "@/schemas/documents";

type Action = "reserve" | "complete" | "cancel" | "content";

export function communicationAttachmentRoute(action: Action, vendor = false) {
  return (request: Request, context: CommunicationContext) =>
    apiHandler(
      async () => {
        const repository = await communicationRepository(vendor);
        const { threadId, messageId, documentId } = await context.params;
        const parent = {
          p_thread_id: z.uuid().parse(threadId),
          p_message_id: z.uuid().parse(messageId),
        };
        const storage = documentStorage("communication_attachment_validate");
        if (action === "content") {
          const disposition = z
            .enum(["view", "download"])
            .parse(
              new URL(request.url).searchParams.get("disposition") ??
                "download",
            );
          const version = mapStoredVersion(
            await repository.rpc("communication_attachment_access", {
              ...parent,
              p_document_id: z.uuid().parse(documentId),
              p_action: disposition === "download" ? "DOWNLOAD" : "VIEW",
            }),
          );
          return documentContentResponse(
            { version, blob: await storage.content(version) },
            disposition === "download",
          );
        }

        const raw = await readJson(request);
        if (action === "reserve") {
          const file = threadAttachmentUploadSchema.parse(raw);
          const reservation = mapUploadReservation(
            await repository.rpc("communication_attachment_reserve", {
              ...parent,
              p_file_name: file.fileName,
              p_mime_type: file.mimeType,
              p_file_size_bytes: file.fileSizeBytes,
            }),
          );
          try {
            return {
              reservationId: reservation.id,
              uploadUrl: await storage.signedUpload(reservation),
              expiresAt: reservation.expiresAt,
            };
          } catch (error) {
            await repository
              .rpc("communication_attachment_cancel", {
                ...parent,
                p_reservation_id: reservation.id,
              })
              .catch(() => undefined);
            throw error;
          }
        }

        const args = {
          ...parent,
          p_reservation_id: completionSchema.parse(raw).reservationId,
        };
        const reservation = mapUploadReservation(
          await repository.rpc("communication_attachment_reservation", args),
        );
        async function cancel() {
          await repository.rpc("communication_attachment_cancel", args);
          await storage.remove(reservation).catch(() => undefined);
        }
        if (action === "cancel") {
          await cancel();
          return { cancelled: true };
        }
        if (reservation.status !== "COMPLETED") {
          if (Date.parse(reservation.expiresAt) <= Date.now())
            throw new AppError(
              "CONFLICT",
              "This upload expired. Choose the attachment again.",
              409,
            );
          try {
            await storage.validate(reservation);
          } catch (error) {
            if (error instanceof AppError && error.statusCode === 400)
              await cancel();
            throw error;
          }
        }
        return mapDocument(
          await repository.rpc("communication_attachment_complete", args),
        );
      },
      { mutation: action !== "content" },
    )(request);
}
