import { createHash } from "node:crypto";
import { apiHandler } from "@/lib/auth/api-handler";
import { readJson } from "@/lib/auth/request-security";
import { consumeAuthAttempt } from "@/lib/auth/rate-limit";
import { createSessionClient } from "@/lib/supabase/session";
import { IdentityRepository } from "@/repositories/identity-repository";
import { AuthService } from "@/services/auth-service";
import { parseEnvironment } from "@/lib/env";
import { forgotPasswordSchema } from "@/schemas/identity";
export const POST = apiHandler(
  async (request) => {
    const input = forgotPasswordSchema.parse(await readJson(request));
    consumeAuthAttempt(
      "recovery:" + createHash("sha256").update(input.email).digest("hex"),
    );
    const client = await createSessionClient();
    return new AuthService(
      client,
      new IdentityRepository(client),
      parseEnvironment(process.env).appUrl,
    ).forgotPassword(input);
  },
  { mutation: true },
);
