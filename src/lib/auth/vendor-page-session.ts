import "server-only";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { requireVendorSession } from "@/lib/auth/vendor-session";
export async function requireVendorPageIdentity(
  options: { allowOnboarding?: boolean } = {},
) {
  try {
    const { identity } = await requireVendorSession({
      readOnly: true,
      allowOnboarding: true,
    });
    if (!options.allowOnboarding && !identity.onboardingComplete)
      redirect("/vendor/profile");
    return identity;
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 401)
      redirect("/vendor/login");
    if (error instanceof AppError && error.statusCode === 403)
      redirect("/vendor/login?error=unavailable");
    throw error;
  }
}
