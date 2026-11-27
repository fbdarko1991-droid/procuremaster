import "server-only";
import { AppError } from "@/lib/errors";

/** Supplemental process-local limit. Supabase Auth enforces provider-side limits across deployments. */
export function createRateLimiter({
  max = 10,
  windowMs = 60_000,
  maxKeys = 5_000,
  now = Date.now,
} = {}) {
  const windows = new Map<string, { count: number; expires: number }>();
  return (key: string): void => {
    const time = now();
    for (const [id, value] of windows)
      if (value.expires <= time) windows.delete(id);
    const existing = windows.get(key);
    if (
      (!existing && windows.size >= maxKeys) ||
      (existing && existing.count >= max)
    )
      throw new AppError(
        "RATE_LIMITED",
        "Too many attempts. Please wait a minute and try again.",
        429,
      );
    windows.set(key, {
      count: (existing?.count ?? 0) + 1,
      expires: existing?.expires ?? time + windowMs,
    });
  };
}

export const consumeAuthAttempt = createRateLimiter();
