import { successResponse } from "@/lib/api-response";

export const dynamic = "force-dynamic";

/** Public process liveness only; never disclose environment or database state. */
export async function GET(): Promise<Response> {
  return successResponse({ status: "ok" }, {}, crypto.randomUUID());
}
