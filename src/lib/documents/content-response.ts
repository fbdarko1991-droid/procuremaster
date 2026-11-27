import "server-only";
import type { StoredDocumentVersion } from "@/types/documents";
export function documentContentResponse(
  { version, blob }: { version: StoredDocumentVersion; blob: Blob },
  download = false,
) {
  const filename = encodeURIComponent(version.fileName).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return new Response(blob.stream(), {
    headers: {
      "Content-Type": version.mimeType,
      "Content-Length": String(blob.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="document"; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy":
        "default-src 'none'; frame-ancestors 'self'; sandbox",
    },
  });
}
