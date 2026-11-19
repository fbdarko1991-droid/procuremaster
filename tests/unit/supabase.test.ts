import { expect, it, vi } from "vitest";
import { createUserClient } from "@/lib/supabase/server";

const create = vi.fn().mockReturnValue({ marker: "client" });
vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => create(...args),
}));

it("uses only the public key and caller token, preserving database RLS", () => {
  const client = createUserClient(
    {
      supabaseUrl: "https://example.supabase.co",
      supabasePublicKey: "sb_publishable_test",
    },
    "user-access-token",
  );
  expect(client).toEqual({ marker: "client" });
  expect(create).toHaveBeenCalledWith(
    "https://example.supabase.co",
    "sb_publishable_test",
    {
      global: { headers: { Authorization: "Bearer user-access-token" } },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    },
  );
});

it("refuses an empty access token", () => {
  expect(() =>
    createUserClient(
      {
        supabaseUrl: "https://example.supabase.co",
        supabasePublicKey: "sb_publishable_test",
      },
      "  ",
    ),
  ).toThrow(expect.objectContaining({ statusCode: 401 }));
});

it("rejects private credentials even if a caller bypasses environment validation", () => {
  expect(() =>
    createUserClient(
      {
        supabaseUrl: "https://example.supabase.co",
        supabasePublicKey: "sb_secret_private-sentinel",
      },
      "user-token",
    ),
  ).toThrow();
});
