import "server-only";
import { Buffer } from "node:buffer";
import { z } from "zod";

export const secureUrlSchema = z.url().refine((value) => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return (
    !url.username &&
    !url.password &&
    (url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
  );
}, "Use HTTPS for remote services.");

export const supabasePublicKeySchema = z
  .string()
  .trim()
  .refine((value) => {
    if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
    const parts = value.split(".");
    if (parts.length !== 3 || !parts[1]) return false;
    try {
      const payload: unknown = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8"),
      );
      return (
        typeof payload === "object" &&
        payload !== null &&
        "role" in payload &&
        payload.role === "anon"
      );
    } catch {
      return false;
    }
  }, "Use a publishable or legacy anon key, never a private key.");

export const supabaseConnectionSchema = z.object({
  supabaseUrl: secureUrlSchema,
  supabasePublicKey: supabasePublicKeySchema,
});
