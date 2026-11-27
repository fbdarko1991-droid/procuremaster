import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { AppError } from "@/lib/errors";
import { requireSession } from "@/lib/auth/session";

const pageIdentity = cache(
  async () => (await requireSession(undefined, true)).identity,
);
export async function requirePageIdentity(permission?: string) {
  let identity;
  try {
    identity = await pageIdentity();
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 401)
      redirect("/login");
    if (error instanceof AppError && error.statusCode === 403)
      redirect("/access-denied");
    throw error;
  }
  if (permission && !identity.permissions.includes(permission))
    redirect("/access-denied");
  return identity;
}
