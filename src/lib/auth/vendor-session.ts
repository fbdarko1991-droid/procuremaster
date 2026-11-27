import "server-only";
import { AppError } from "@/lib/errors";
import { assertAuthAvailable } from "@/lib/auth/provider-errors";
import { createVendorSessionClient } from "@/lib/supabase/vendor-session";
import { VendorRepository } from "@/repositories/vendor-repository";
export async function requireVendorSession(
  options: { readOnly?: boolean; allowOnboarding?: boolean } = {},
) {
  const client = await createVendorSessionClient(options.readOnly);
  const { data, error } = await client.auth.getUser();
  assertAuthAvailable(error);
  if (error || !data.user)
    throw new AppError(
      "UNAUTHORIZED",
      "Please sign in to the vendor portal.",
      401,
    );
  const repository = new VendorRepository(client),
    identity = await repository.context();
  if (
    !identity ||
    identity.contact.status !== "ACTIVE" ||
    !["INVITED", "ACTIVE"].includes(identity.company.status)
  )
    throw new AppError(
      "FORBIDDEN",
      "Your vendor account is not available. Contact the procurement team.",
      403,
    );
  if (!options.allowOnboarding && !identity.onboardingComplete)
    throw new AppError(
      "FORBIDDEN",
      "Complete your company profile before participating in procurement events.",
      403,
    );
  return { client, repository, identity };
}
