import "server-only";
import { requireSession } from "@/lib/auth/session";
import { IdentityAdministrationService } from "@/services/identity-administration-service";
export async function administration(permission: string) {
  const { identity, repository } = await requireSession(permission);
  return new IdentityAdministrationService(identity, repository);
}
