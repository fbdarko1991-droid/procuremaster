import "server-only";
import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { supabaseConnectionSchema } from "@/schemas/supabase";

/** The access token must come from a verified server session. No privileged RLS bypass. */
export function createUserClient(
  config: { supabaseUrl: string; supabasePublicKey: string },
  accessToken: string,
) {
  const validated = supabaseConnectionSchema.safeParse(config);
  if (!validated.success)
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "The workspace connection is not configured correctly.",
      500,
    );
  if (!accessToken.trim())
    throw new AppError("UNAUTHORIZED", "Please sign in to continue.", 401);
  return createClient(
    validated.data.supabaseUrl,
    validated.data.supabasePublicKey,
    {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
}
