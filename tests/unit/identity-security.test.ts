import { describe, it, expect } from "vitest";
import {
  loginSchema,
  passwordSchema,
  createUserSchema,
  createRoleSchema,
} from "@/schemas/identity";
import { assertSameOrigin, readJson } from "@/lib/auth/request-security";
import { createRateLimiter } from "@/lib/auth/rate-limit";

describe("identity validation", () => {
  it("requires the documented password policy without trimming passwords", () => {
    expect(passwordSchema.safeParse("ProcureTest!2026").success).toBe(true);
    for (const password of [
      "shortA1!",
      "abcdefghijkl1!",
      "ABCDEFGHIJKL1!",
      "NoNumbersHere!",
      "NoSpecialChar123",
    ])
      expect(passwordSchema.safeParse(password).success).toBe(false);
    expect(
      loginSchema.parse({
        email: " Admin@Example.com ",
        password: " old password ",
      }).password,
    ).toBe(" old password ");
  });
  it("normalizes email and refuses unknown fields and empty role sets", () => {
    expect(
      loginSchema.parse({ email: " Admin@Example.com ", password: "x" }).email,
    ).toBe("admin@example.com");
    expect(
      loginSchema.safeParse({
        email: "a@example.com",
        password: "x",
        role: "ADMIN",
      }).success,
    ).toBe(false);
    expect(
      createUserSchema.safeParse({
        email: "a@example.com",
        firstName: "A",
        lastName: "User",
        password: "ProcureTest!2026",
        roleIds: [],
      }).success,
    ).toBe(false);
    expect(
      createRoleSchema.safeParse({
        code: "role with spaces",
        name: "Role",
        description: "",
        permissionIds: [],
      }).success,
    ).toBe(false);
  });
});

describe("request security", () => {
  it("rejects absent/cross-site origins, accepts the configured origin only", () => {
    const make = (origin?: string) =>
      new Request("https://app.example/api/v1/users", {
        method: "POST",
        headers: origin ? { origin } : {},
      });
    expect(() => assertSameOrigin(make(), "https://app.example")).toThrow();
    expect(() =>
      assertSameOrigin(make("https://evil.example"), "https://app.example"),
    ).toThrow();
    expect(() =>
      assertSameOrigin(make("https://app.example"), "https://app.example"),
    ).not.toThrow();
  });
  it("rejects malformed, oversized and non-JSON requests without disclosing contents", async () => {
    const body = (text: string, type = "application/json") =>
      new Request("https://app.example", {
        method: "POST",
        headers: { "content-type": type },
        body: text,
      });
    await expect(readJson(body("{private-sentinel"))).rejects.toThrow(
      "valid JSON",
    );
    await expect(
      readJson(body("private-sentinel", "text/plain")),
    ).rejects.toThrow();
    await expect(
      readJson(body(JSON.stringify({ data: "x".repeat(17000) }))),
    ).rejects.toThrow();
    await expect(readJson(body('{"ok":true}'))).resolves.toEqual({ ok: true });
  });
});

describe("supplemental rate limiting", () => {
  it("limits repeated attempts, restores after the window and bounds retained keys", () => {
    let time = 1000;
    const consume = createRateLimiter({
      max: 2,
      windowMs: 1000,
      maxKeys: 2,
      now: () => time,
    });
    consume("login:a");
    consume("login:a");
    expect(() => consume("login:a")).toThrow(
      expect.objectContaining({ statusCode: 429 }),
    );
    consume("login:b");
    expect(() => consume("login:c")).toThrow(
      expect.objectContaining({ statusCode: 429 }),
    );
    time = 2001;
    expect(() => consume("login:a")).not.toThrow();
  });
});
