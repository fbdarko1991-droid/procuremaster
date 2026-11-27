import { apiHandler } from "@/lib/auth/api-handler";
import { readJson } from "@/lib/auth/request-security";
import {
  createSessionClient,
  clearSessionCookies,
} from "@/lib/supabase/session";
import { IdentityRepository } from "@/repositories/identity-repository";
import { AuthService } from "@/services/auth-service";
import { parseEnvironment } from "@/lib/env";
export const POST = apiHandler(
  async (request) => {
    const client = await createSessionClient();
    const result = await new AuthService(
      client,
      new IdentityRepository(client),
      parseEnvironment(process.env).appUrl,
    ).resetPassword(await readJson(request));
    await clearSessionCookies();
    return result;
  },
  { mutation: true },
);
