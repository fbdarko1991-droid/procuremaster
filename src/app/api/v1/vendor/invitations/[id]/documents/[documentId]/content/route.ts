import { apiHandler } from "@/lib/auth/api-handler";
import { vendorDocuments } from "@/lib/auth/vendor";
import { documentContentSchema } from "@/schemas/documents";
import { documentContentResponse } from "@/lib/documents/content-response";
export const maxDuration = 60;
export async function GET(
  request: Request,
  c: { params: Promise<{ id: string; documentId: string }> },
) {
  return apiHandler(async () => {
    const p = await c.params,
      q = documentContentSchema.parse(
        Object.fromEntries(new URL(request.url).searchParams),
      );
    return documentContentResponse(
      await (
        await vendorDocuments(false)
      ).rfpContent(
        p.id,
        p.documentId,
        q.versionId,
        q.disposition === "download" ? "DOWNLOAD" : "VIEW",
      ),
      q.disposition === "download",
    );
  })(request);
}
