import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { parseEnvironment } from "@/lib/env";
import { authCookieOptions } from "@/lib/supabase/session";
export const VENDOR_COOKIE_NAME = "sb-procuremaster-vendor-auth-token";
export const VENDOR_INVITATION_COOKIE = "procuremaster-vendor-invitation";
export const VENDOR_CLAIM_COOKIE = "procuremaster-vendor-activation-claim";
export const VENDOR_RECOVERY_COOKIE = "procuremaster-vendor-recovery";
export function isVendorCookie(name: string) {
  return (
    name.startsWith(VENDOR_COOKIE_NAME) ||
    [
      VENDOR_INVITATION_COOKIE,
      VENDOR_CLAIM_COOKIE,
      VENDOR_RECOVERY_COOKIE,
    ].includes(name)
  );
}
export async function createVendorSessionClient(readOnly = false) {
  const store = await cookies(),
    config = parseEnvironment(process.env);
  return createServerClient(config.supabaseUrl, config.supabasePublicKey, {
    cookieOptions: {
      ...authCookieOptions(config.appUrl),
      name: VENDOR_COOKIE_NAME,
    },
    cookies: {
      getAll: () => store.getAll(),
      setAll(values) {
        if (readOnly) return;
        for (const { name, value, options } of values)
          store.set(name, value, {
            ...options,
            ...authCookieOptions(config.appUrl),
          });
      },
    },
  });
}
export async function vendorFlowCookie(name: string, value?: string) {
  const store = await cookies();
  if (value === undefined) return store.get(name)?.value;
  store.set(name, value, {
    ...authCookieOptions(parseEnvironment(process.env).appUrl),
    maxAge: value ? 3600 : 0,
  });
  return value;
}
export async function clearVendorSessionCookies() {
  const store = await cookies();
  for (const cookie of store.getAll())
    if (isVendorCookie(cookie.name))
      store.set(cookie.name, "", {
        ...authCookieOptions(parseEnvironment(process.env).appUrl),
        maxAge: 0,
      });
}
