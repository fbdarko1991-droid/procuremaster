import { NextResponse } from "next/server";
import {
  createSessionClient,
  clearSessionCookies,
} from "@/lib/supabase/session";
import { parseEnvironment } from "@/lib/env";
/** Recovery only. This route cannot be used for passwordless login or an arbitrary redirect. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const config = parseEnvironment(process.env);
  const token = url.searchParams.get("token_hash");
  if (
    url.searchParams.get("type") === "recovery" &&
    token &&
    /^[a-fA-F0-9]{32,128}$/.test(token)
  ) {
    const client = await createSessionClient();
    const result = await client.auth.verifyOtp({
      token_hash: token,
      type: "recovery",
    });
    if (!result.error) {
      const response = NextResponse.redirect(
        new URL("/reset-password", config.appUrl),
      );
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("Referrer-Policy", "no-referrer");
      return response;
    }
  }
  await clearSessionCookies();
  return NextResponse.redirect(
    new URL("/forgot-password?error=expired", config.appUrl),
  );
}
