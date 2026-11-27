import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { parseEnvironment } from "@/lib/env";
import { authCookieOptions } from "@/lib/supabase/session";
import {
  isVendorCookie,
  VENDOR_COOKIE_NAME,
} from "@/lib/supabase/vendor-session";
import { VendorRepository } from "@/repositories/vendor-repository";
export async function vendorProxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/vendor/access-denied")
    return NextResponse.next({ status: 403 });
  const api = path.startsWith("/api/"),
    publicPage = [
      "/vendor/login",
      "/vendor/forgot-password",
      "/vendor/reset-password",
      "/vendor/activate",
      "/vendor/auth/callback",
    ].includes(path);
  const protectedPage = !api && !publicPage;
  if (!request.cookies.getAll().some((cookie) => isVendorCookie(cookie.name)))
    return protectedPage
      ? NextResponse.redirect(new URL("/vendor/login", request.url))
      : NextResponse.next();
  const config = parseEnvironment(process.env);
  let response = NextResponse.next({ request });
  const client = createServerClient(
    config.supabaseUrl,
    config.supabasePublicKey,
    {
      cookieOptions: {
        ...authCookieOptions(config.appUrl),
        name: VENDOR_COOKIE_NAME,
      },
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
    target.headers.set("Referrer-Policy", "no-referrer");
    return target;
  }
  const { data, error } = await client.auth.getUser();
  if (!protectedPage) return finish();
  if (error || !data.user)
    return finish(NextResponse.redirect(new URL("/vendor/login", request.url)));
  try {
    const identity = await new VendorRepository(client).context();
    if (
      !identity ||
      identity.contact.status !== "ACTIVE" ||
      !["INVITED", "ACTIVE"].includes(identity.company.status)
    )
      return finish(
        NextResponse.rewrite(new URL("/vendor/access-denied", request.url), {
          status: 403,
        }),
      );
    if (
      !identity.onboardingComplete &&
      !path.startsWith("/vendor/profile") &&
      !path.startsWith("/vendor/compliance")
    )
      return finish(
        NextResponse.redirect(new URL("/vendor/profile", request.url)),
      );
  } catch {
    return finish(
      NextResponse.rewrite(new URL("/workspace-unavailable", request.url), {
        status: 503,
      }),
    );
  }
  return finish();
}
