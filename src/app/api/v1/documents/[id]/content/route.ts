import { apiHandler } from "@/lib/auth/api-handler";
import { documents } from "@/lib/auth/documents";
import { documentContentSchema } from "@/schemas/documents";

export const maxDuration = 60;
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return apiHandler(async () => {
    const query = documentContentSchema.parse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const { version, blob } = await (
      await documents()
    ).content((await context.params).id, query.versionId, query.disposition);
    const filename = encodeURIComponent(version.fileName).replace(
      /[!'()*]/g,
      (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    return new Response(blob.stream(), {
      headers: {
        "Content-Type": version.mimeType,
        "Content-Length": String(blob.size),
        "Content-Disposition": `${query.disposition === "download" ? "attachment" : "inline"}; filename="document"; filename*=UTF-8''${filename}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy":
          "default-src 'none'; frame-ancestors 'self'; sandbox",
      },
    });
  })(request);
}
