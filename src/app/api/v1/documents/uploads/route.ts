import { apiHandler } from "@/lib/auth/api-handler";
import { documents } from "@/lib/auth/documents";
import { readJson } from "@/lib/auth/request-security";
import { documentUploadSchema } from "@/schemas/documents";

export const POST = apiHandler(
  async (request) => {
    const input = documentUploadSchema.parse(await readJson(request));
    return (
      await documents(
        input.entityType && input.entityType !== "WORKSPACE"
          ? undefined
          : input.documentId
            ? "documents.version"
            : "documents.upload",
      )
    ).reserve(input);
  },
  { mutation: true },
);
