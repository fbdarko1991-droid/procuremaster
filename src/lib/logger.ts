import "server-only";
import { z } from "zod";
import { errorCodes } from "@/lib/errors";

const metadataSchema = z.object({
  code: z.enum(errorCodes).optional(),
  requestId: z.uuid().optional(),
  operation: z
    .enum(["health", "environment", "audit", "authorization", "supabase"])
    .optional(),
});
type Metadata = z.infer<typeof metadataSchema>;
type LogEntry = Metadata & { level: "info" | "error"; timestamp: string };

export function createLogger(
  write: (entry: LogEntry) => void = (entry) => {
    if (entry.level === "error") console.error(JSON.stringify(entry));
    else console.info(JSON.stringify(entry));
  },
) {
  function log(level: LogEntry["level"], metadata: Metadata): void {
    const code = metadataSchema.shape.code.safeParse(metadata.code);
    const requestId = metadataSchema.shape.requestId.safeParse(
      metadata.requestId,
    );
    const operation = metadataSchema.shape.operation.safeParse(
      metadata.operation,
    );
    write({
      level,
      timestamp: new Date().toISOString(),
      ...(code.success ? { code: code.data } : {}),
      ...(requestId.success ? { requestId: requestId.data } : {}),
      ...(operation.success ? { operation: operation.data } : {}),
    });
  }
  return {
    info: (metadata: Metadata) => log("info", metadata),
    error: (metadata: Metadata) => log("error", metadata),
  };
}
