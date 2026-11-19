import { describe, expect, it } from "vitest";
import {
  parseEnvironment,
  requireSecret,
  validateStartupEnvironment,
} from "@/lib/env";
import { AppError } from "@/lib/errors";
const configuration = {
  APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test",
};
describe("configuration", () => {
  it("validates public configuration independently of private credentials", () => {
    expect(parseEnvironment(configuration).appUrl).toBe(configuration.APP_URL);
  });
  it("starts with public configuration after the approved private-key deferral", () => {
    expect(validateStartupEnvironment(configuration)).toEqual(
      parseEnvironment(configuration),
    );
    expect(() =>
      validateStartupEnvironment({
        ...configuration,
        GOOGLE_GEMINI_API_KEY: "test-only-gemini",
      }),
    ).not.toThrow();
    expect(
      validateStartupEnvironment({
        ...configuration,
        GOOGLE_GEMINI_API_KEY: "test-only-gemini",
        SUPABASE_SERVICE_ROLE_KEY: "test-only-service",
      }),
    ).toEqual(parseEnvironment(configuration));
  });
  it("rejects missing configuration without exposing supplied values", () => {
    expect(() =>
      parseEnvironment({ GOOGLE_GEMINI_API_KEY: "private-sentinel" }),
    ).toThrow("APP_URL");
    expect(() =>
      parseEnvironment({ GOOGLE_GEMINI_API_KEY: "private-sentinel" }),
    ).not.toThrow("private-sentinel");
  });
  it("rejects insecure remote URLs", () => {
    expect(() =>
      parseEnvironment({ ...configuration, APP_URL: "http://public.example" }),
    ).toThrow("APP_URL");
    expect(() =>
      parseEnvironment({
        ...configuration,
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
      }),
    ).toThrow("NEXT_PUBLIC_SUPABASE_URL");
  });
  it("rejects private Supabase keys in public configuration", () => {
    const serviceRole = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.signature`;
    for (const key of ["sb_secret_private-sentinel", serviceRole]) {
      expect(() =>
        parseEnvironment({
          ...configuration,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
        }),
      ).toThrow("NEXT_PUBLIC_SUPABASE_ANON_KEY");
      expect(() =>
        parseEnvironment({
          ...configuration,
          NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
        }),
      ).not.toThrow(key);
    }
  });
  it("rejects missing private credentials and trims configured values", () => {
    expect(() => requireSecret({}, "GOOGLE_GEMINI_API_KEY")).toThrow(AppError);
    expect(
      requireSecret(
        { GOOGLE_GEMINI_API_KEY: " configured " },
        "GOOGLE_GEMINI_API_KEY",
      ),
    ).toBe("configured");
  });
});
