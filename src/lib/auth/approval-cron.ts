import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { requireSecret } from "@/lib/env";
import { AppError } from "@/lib/errors";
export function assertApprovalCronAuthorization(
  request: Request,
  environment: Record<string, unknown>,
) {
  const secret = requireSecret(environment, "CRON_SECRET");
  const hash = (value: string) => createHash("sha256").update(value).digest();
  if (
    !timingSafeEqual(
      hash(request.headers.get("authorization") ?? ""),
      hash(`Bearer ${secret}`),
    )
  )
    throw new AppError(
      "UNAUTHORIZED",
      "Scheduler authentication is required.",
      401,
    );
}
