import { apiHandler } from "@/lib/auth/api-handler";
import { requireSession } from "@/lib/auth/session";
import { clearSessionCookies } from "@/lib/supabase/session";
import { AuthService } from "@/services/auth-service";
import { parseEnvironment } from "@/lib/env";

export const POST = apiHandler(
  async () => {
    try {
      const { client, repository } = await requireSession();
      return await new AuthService(
        client,
        repository,
        parseEnvironment(process.env).appUrl,
      ).logout();
    } finally {
      await clearSessionCookies();
    }
  },
  { mutation: true },
);
