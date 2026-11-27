import { NextResponse } from "next/server";
import {
  createSessionClient,
  clearSessionCookies,
} from "@/lib/supabase/session";
import { parseEnvironment } from "@/lib/env";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = parseEnvironment(process.env);
  const code = url.searchParams.get("code");
  const next =
    url.searchParams.get("next") === "/reset-password"
      ? "/reset-password"
      : "/dashboard";
  if (code && code.length < 2048) {
    const client = await createSessionClient();
    const result = await client.auth.exchangeCodeForSession(code);
    if (!result.error) {
      const verified = await client.auth.getUser();
      if (!verified.error && verified.data.user) {
        const response = NextResponse.redirect(new URL(next, config.appUrl));
        response.headers.set("Cache-Control", "private, no-store");
        response.headers.set("Referrer-Policy", "no-referrer");
        return response;
      }
    }
  }
  await clearSessionCookies();
  return NextResponse.redirect(
    new URL("/forgot-password?error=expired", config.appUrl),
  );
}
