import "server-only";
import { z } from "zod";
import { AppError } from "@/lib/errors";

const principalSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  kind: z.enum(["internal", "vendor"]),
  permissions: z.array(z.string().min(1)),
});

/** Construct only from verified server sessions and database permission grants. */
export type Principal = z.infer<typeof principalSchema>;

/** This guard checks permission and organization. Resource ownership and RLS remain mandatory. */
export function requirePermission(
  principal: Principal | null,
  permission: string,
  organizationId: string,
  requiredKind: Principal["kind"] = "internal",
): Principal {
  if (!principalSchema.safeParse(principal).success || !principal) {
    throw new AppError("UNAUTHORIZED", "Please sign in to continue.", 401);
  }
  if (
    !z.uuid().safeParse(organizationId).success ||
    principal.organizationId !== organizationId ||
    principal.kind !== requiredKind ||
    !principal.permissions.includes(permission)
  ) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to access this resource.",
      403,
    );
  }
  return principal;
}
