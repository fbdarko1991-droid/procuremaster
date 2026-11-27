import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { secureUrlSchema, supabasePublicKeySchema } from "@/schemas/supabase";

const publicEnvironmentSchema = z.object({
  APP_URL: secureUrlSchema,
  NEXT_PUBLIC_SUPABASE_URL: secureUrlSchema,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: supabasePublicKeySchema,
});

type EnvironmentInput = Record<string, unknown>;
type SecretName =
  "GOOGLE_GEMINI_API_KEY" | "SUPABASE_SERVICE_ROLE_KEY" | "CRON_SECRET";

/** Returns only public configuration; validation failures never include supplied values. */
export function parseEnvironment(input: EnvironmentInput) {
  const result = publicEnvironmentSchema.safeParse(input);
  if (!result.success) {
    const fields = [
      ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
    ];
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      `Configuration required: ${fields.join(", ")}.`,
      500,
    );
  }
  return {
    appUrl: result.data.APP_URL,
    supabaseUrl: result.data.NEXT_PUBLIC_SUPABASE_URL,
    supabasePublicKey: result.data.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  };
}

export function requireSecret(
  input: EnvironmentInput,
  name: SecretName,
): string {
  const result = z.string().trim().min(1).safeParse(input[name]);
  if (!result.success)
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      `Server configuration required: ${name}.`,
      500,
    );
  return result.data;
}

/** User-approved exception to §16.38: private keys are required at their capability boundaries. */
export function validateStartupEnvironment(input: EnvironmentInput) {
  return parseEnvironment(input);
}
