import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { parseEnvironment } from "@/lib/env";
import { authCookieOptions } from "@/lib/supabase/session";
import { IdentityRepository } from "@/repositories/identity-repository";
import { assertAuthAvailable } from "@/lib/auth/provider-errors";
import { vendorProxy } from "@/lib/auth/vendor-proxy";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (
    path === "/vendor" ||
    path.startsWith("/vendor/") ||
    path.startsWith("/api/v1/vendor/")
  )
    return vendorProxy(request);
  if (path === "/access-denied") return NextResponse.next({ status: 403 });
  if (path === "/workspace-unavailable")
    return NextResponse.next({ status: 503 });
  const page =
    path.startsWith("/dashboard") ||
    path.startsWith("/settings") ||
    path.startsWith("/documents") ||
    path.startsWith("/procurements") ||
    path.startsWith("/rfps") ||
    path.startsWith("/proposals") ||
    path.startsWith("/approvals") ||
    path.startsWith("/notifications") ||
    path.startsWith("/vendors");
  const hasCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));
  if (!hasCookie)
    return page
      ? NextResponse.redirect(new URL("/login", request.url))
      : NextResponse.next();
  const config = parseEnvironment(process.env);
  let response = NextResponse.next({ request });
  const client = createServerClient(
    config.supabaseUrl,
    config.supabasePublicKey,
    {
      cookieOptions: authCookieOptions(config.appUrl),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(values) {
          for (const { name, value } of values)
            request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of values)
            response.cookies.set(name, value, {
              ...options,
              ...authCookieOptions(config.appUrl),
            });
        },
      },
    },
  );
  function finish(target = response) {
    if (target !== response)
      for (const cookie of response.cookies.getAll())
        target.cookies.set(cookie);
    target.headers.set("Cache-Control", "private, no-store");
    target.headers.set("Vary", "Cookie");
    return target;
  }
  const { data, error } = await client.auth.getUser();
  if (!page) return finish();
  try {
    assertAuthAvailable(error);
  } catch {
    return finish(
      NextResponse.rewrite(new URL("/workspace-unavailable", request.url), {
        status: 503,
      }),
    );
  }
  if (error || !data.user)
    return finish(NextResponse.redirect(new URL("/login", request.url)));
  try {
    const identity = await new IdentityRepository(client).current();
    const permissions = path.startsWith("/approvals")
      ? ["approvals.read"]
      : path.startsWith("/proposals")
        ? ["proposals.read"]
        : path.startsWith("/vendors")
          ? ["vendors.read"]
          : path.startsWith("/procurements/new")
            ? ["procurements.create"]
            : path.startsWith("/procurements")
              ? ["procurements.read_own", "procurements.read_all"]
              : path.startsWith("/rfps")
                ? ["rfps.read", "rfps.manage"]
                : path.startsWith("/notifications")
                  ? ["notifications.read"]
                  : path.startsWith("/settings/departments")
                    ? ["departments.manage"]
                    : path.startsWith("/documents")
                      ? ["documents.read"]
                      : path.startsWith("/settings/users")
                        ? ["identity.users.read"]
                        : path.startsWith("/settings/roles")
                          ? ["identity.roles.read"]
                          : [];
    if (
      !identity ||
      identity.user.status !== "ACTIVE" ||
      (permissions.length > 0 &&
        !permissions.some((permission) =>
          identity.permissions.includes(permission),
        )) ||
      (path === "/settings" &&
        !identity.permissions.some(
          (value) =>
            value === "identity.users.read" || value === "identity.roles.read",
        ))
    ) {
      if (identity)
        await new IdentityRepository(client).recordEvent("ACCESS_DENIED", {
          route: path,
        });
      return finish(
        NextResponse.rewrite(new URL("/access-denied", request.url), {
          status: 403,
        }),
      );
    }
  } catch {
    return finish(
      NextResponse.rewrite(new URL("/workspace-unavailable", request.url), {
        status: 503,
      }),
    );
  }
  return finish();
}
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/settings/:path*",
    "/documents/:path*",
    "/procurements/:path*",
    "/rfps/:path*",
    "/proposals/:path*",
    "/approvals/:path*",
    "/notifications/:path*",
    "/vendors/:path*",
    "/vendor/:path*",
    "/access-denied",
    "/workspace-unavailable",
    "/reset-password",
    "/api/v1/:path*",
  ],
};
