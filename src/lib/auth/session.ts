import "server-only";
import { AppError } from "@/lib/errors";
import { createSessionClient } from "@/lib/supabase/session";
import { IdentityRepository } from "@/repositories/identity-repository";
import { requirePermission } from "@/services/authorization-service";
import { assertAuthAvailable } from "@/lib/auth/provider-errors";

export async function requireSession(permission?: string, readOnly = false) {
  const client = await createSessionClient(readOnly);
  const { data, error } = await client.auth.getUser();
  assertAuthAvailable(error);
  if (error || !data.user)
    throw new AppError("UNAUTHORIZED", "Please sign in to continue.", 401);
  const repository = new IdentityRepository(client);
  const identity = await repository.current();
  if (!identity || identity.user.status !== "ACTIVE")
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to access this resource.",
      403,
    );
  if (permission) {
    try {
      requirePermission(
        {
          id: identity.user.id,
          organizationId: identity.user.organizationId,
          kind: "internal",
          permissions: identity.permissions,
        },
        permission,
        identity.user.organizationId,
      );
    } catch (error) {
      await repository.recordEvent("ACCESS_DENIED", {
        reason_code: "MISSING_PERMISSION",
      });
      throw error;
    }
  }
  return { client, repository, identity };
}
