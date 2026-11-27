import "server-only";
import { AppError } from "@/lib/errors";
export function assertAuthAvailable(
  error: { status?: number; name?: string } | null,
) {
  if (
    error &&
    (error.name === "AuthRetryableFetchError" ||
      error.status === 0 ||
      (error.status !== undefined && error.status >= 500))
  )
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "Sign-in is temporarily unavailable. Please try again.",
      503,
    );
}
