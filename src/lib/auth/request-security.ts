import "server-only";
import { AppError } from "@/lib/errors";

export function assertSameOrigin(request: Request, appUrl: string): void {
  if (request.headers.get("origin") !== new URL(appUrl).origin)
    throw new AppError(
      "FORBIDDEN",
      "This request could not be verified. Reload the page and try again.",
      403,
    );
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw new AppError("FORBIDDEN", "This request could not be verified.", 403);
}

export async function readJson(
  request: Request,
  maxBytes = 16_384,
): Promise<unknown> {
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  )
    throw new AppError("VALIDATION_ERROR", "Send a valid JSON request.", 415);
  const reader = request.body?.getReader();
  if (!reader)
    throw new AppError("VALIDATION_ERROR", "Send valid JSON information.", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new AppError(
          "VALIDATION_ERROR",
          "This request is too large.",
          413,
        );
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let position = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, position);
      position += chunk.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("VALIDATION_ERROR", "Send valid JSON information.", 400);
  } finally {
    reader.releaseLock();
  }
}
