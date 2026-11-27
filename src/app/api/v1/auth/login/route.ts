import { createHash } from "node:crypto";
import { apiHandler } from "@/lib/auth/api-handler";
import { readJson } from "@/lib/auth/request-security";
import { consumeAuthAttempt } from "@/lib/auth/rate-limit";
import { createSessionClient } from "@/lib/supabase/session";
import { IdentityRepository } from "@/repositories/identity-repository";
import { AuthService } from "@/services/auth-service";
import { parseEnvironment } from "@/lib/env";
import { loginSchema } from "@/schemas/identity";

export const POST = apiHandler(
  async (request) => {
    const input = loginSchema.parse(await readJson(request));
    consumeAuthAttempt(
      "login:" + createHash("sha256").update(input.email).digest("hex"),
    );
    const client = await createSessionClient();
    return new AuthService(
      client,
      new IdentityRepository(client),
      parseEnvironment(process.env).appUrl,
    ).login(input);
  },
  { mutation: true },
);
