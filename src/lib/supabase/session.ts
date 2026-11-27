import "server-only";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { parseEnvironment } from "@/lib/env";

export function authCookieOptions(appUrl: string): CookieOptions {
  return {
    httpOnly: true,
    secure: new URL(appUrl).protocol === "https:",
    sameSite: "lax",
    path: "/",
  };
}

export async function createSessionClient(readOnly = false) {
  const store = await cookies();
  const config = parseEnvironment(process.env);
  return createServerClient(config.supabaseUrl, config.supabasePublicKey, {
    cookieOptions: authCookieOptions(config.appUrl),
    cookies: {
      getAll() {
        return store.getAll();
      },
      setAll(values) {
        if (readOnly) return; // Proxy owns refresh writes during Server Component rendering.
        for (const { name, value, options } of values)
          store.set(name, value, {
            ...options,
            ...authCookieOptions(config.appUrl),
          });
      },
    },
  });
}

export async function clearSessionCookies() {
  const store = await cookies();
  const config = parseEnvironment(process.env);
  for (const cookie of store.getAll())
    if (
      cookie.name.startsWith("sb-") &&
      !cookie.name.startsWith("sb-procuremaster-vendor-auth-token")
    )
      store.set(cookie.name, "", {
        ...authCookieOptions(config.appUrl),
        maxAge: 0,
      });
}
