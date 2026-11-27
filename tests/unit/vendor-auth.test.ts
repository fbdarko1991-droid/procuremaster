import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VendorRepository } from "@/repositories/vendor-repository";
import { VendorAuthService } from "@/services/vendor-auth-service";
function fixture() {
  const auth = {
    signInWithPassword: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: "auth" } }, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    getUser: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: "auth" } }, error: null }),
    updateUser: vi.fn().mockResolvedValue({ error: null }),
    setSession: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
  };
  const repository = {
    context: vi.fn().mockResolvedValue(null),
    call: vi.fn().mockResolvedValue({ ok: true }),
  };
  const state = new Map<string, string>();
  const flow = {
    get: async (key: string) => state.get(key),
    set: async (key: string, value: string) => {
      state.set(key, value);
    },
  };
  return {
    auth,
    repository,
    state,
    service: new VendorAuthService(
      { auth } as unknown as SupabaseClient,
      repository as unknown as VendorRepository,
      "http://127.0.0.1:3000",
      flow,
    ),
  };
}
it("rejects provider-authenticated internal accounts without vendor membership and removes only local vendor session", async () => {
  const { service, auth } = fixture();
  await expect(
    service.login({
      email: "internal@example.com",
      password: "SomePassword!22",
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});
it("does not change a password before a verified invitation claim", async () => {
  const { service, auth, repository, state } = fixture();
  state.set("invitation", "a".repeat(43));
  repository.call.mockRejectedValueOnce(new Error("expired"));
  await expect(
    service.activate({
      password: "ValidNew!Password2026",
      confirmPassword: "ValidNew!Password2026",
    }),
  ).rejects.toThrow();
  expect(auth.updateUser).not.toHaveBeenCalled();
});
it("claims activation before provider password update and finalizes only after success", async () => {
  const { service, auth, repository, state } = fixture();
  state.set("invitation", "a".repeat(43));
  repository.call
    .mockResolvedValueOnce({ claimId: "b8d9005a-86a0-442d-986f-934d357fb55a" })
    .mockResolvedValueOnce({
      identity: { company: {}, contact: {}, onboardingComplete: false },
    });
  await service.activate({
    password: "ValidNew!Password2026",
    confirmPassword: "ValidNew!Password2026",
  });
  expect(repository.call.mock.invocationCallOrder[0]).toBeLessThan(
    auth.updateUser.mock.invocationCallOrder[0]!,
  );
  expect(auth.updateUser.mock.invocationCallOrder[0]).toBeLessThan(
    repository.call.mock.invocationCallOrder[1]!,
  );
  expect(state.get("invitation")).toBe("");
});
it("password recovery confirmation does not reveal provider membership failures", async () => {
  const { service, auth } = fixture();
  const first = await service.forgot({ email: "one@example.com" });
  auth.resetPasswordForEmail.mockResolvedValueOnce({
    error: { message: "private missing user" },
  });
  expect(await service.forgot({ email: "two@example.com" })).toEqual(first);
});
it("rejects reset without a recovery confirmation marker", async () => {
  const { service, auth } = fixture();
  await expect(
    service.reset({
      password: "ValidNew!Password2026",
      confirmPassword: "ValidNew!Password2026",
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(auth.updateUser).not.toHaveBeenCalled();
});
it("ordinary login tokens cannot be relabeled as recovery proof", async () => {
  const { service, auth } = fixture();
  await expect(
    service.confirm({
      accessToken: "ordinary-login-token",
      refreshToken: "ordinary-refresh-token",
      type: "recovery",
    }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(auth.setSession).not.toHaveBeenCalled();
});
it("a forged PKCE recovery flag cannot relabel a provider password session", async () => {
  const { auth, repository, state } = fixture();
  const token = `header.${Buffer.from(JSON.stringify({ sub: "auth", session_id: "c9ba6d69-8e7c-4f1f-ac91-cdc4b62b85bb", amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }] })).toString("base64url")}.signature`;
  Object.assign(auth, {
    exchangeCodeForSession: vi
      .fn()
      .mockResolvedValue({ data: { redirectType: "recovery" }, error: null }),
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { session: { access_token: token } } }),
  });
  repository.context.mockResolvedValue({
    company: { status: "ACTIVE" },
    contact: { status: "ACTIVE" },
  });
  const issue = vi.fn().mockResolvedValue(undefined);
  const service = new VendorAuthService(
    { auth } as unknown as SupabaseClient,
    repository as unknown as VendorRepository,
    "http://127.0.0.1:3000",
    {
      get: async (key) => state.get(key),
      set: async (key, value) => {
        state.set(key, value);
      },
    },
    issue,
  );
  await expect(
    service.confirm({ code: "valid-code-with-forged-purpose-flag" }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(issue).not.toHaveBeenCalled();
});
it("provider-verified recovery OTP issues a random session-bound nonce even when AMR is otp", async () => {
  const { auth, repository, state } = fixture();
  const sessionId = "c9ba6d69-8e7c-4f1f-ac91-cdc4b62b85bb";
  const token = `header.${Buffer.from(JSON.stringify({ sub: "auth", session_id: sessionId, amr: [{ method: "otp", timestamp: Math.floor(Date.now() / 1000) }] })).toString("base64url")}.signature`;
  Object.assign(auth, {
    verifyOtp: vi.fn().mockResolvedValue({ error: null }),
    getSession: vi
      .fn()
      .mockResolvedValue({ data: { session: { access_token: token } } }),
  });
  repository.context.mockResolvedValue({
    company: { status: "ACTIVE" },
    contact: { status: "ACTIVE" },
  });
  const issue = vi.fn().mockResolvedValue(undefined);
  const service = new VendorAuthService(
    { auth } as unknown as SupabaseClient,
    repository as unknown as VendorRepository,
    "http://127.0.0.1:3000",
    {
      get: async (key) => state.get(key),
      set: async (key, value) => {
        state.set(key, value);
      },
    },
    issue,
  );
  await expect(
    service.confirm({ tokenHash: "a".repeat(64), type: "recovery" }),
  ).resolves.toEqual({ redirectTo: "/vendor/reset-password" });
  expect(issue).toHaveBeenCalledWith(
    "auth",
    sessionId,
    expect.stringMatching(/^[a-f0-9]{64}$/),
  );
  expect(state.get("recovery")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(state.get("recovery")).not.toBe("auth");
});
it("a forged recovery cookie cannot reach the provider password update", async () => {
  const { service, auth, repository, state } = fixture();
  state.set("recovery", "auth");
  repository.context.mockResolvedValue({
    company: { status: "ACTIVE" },
    contact: { status: "ACTIVE" },
  });
  Object.assign(repository, {
    rpc: vi.fn().mockRejectedValue(new Error("nonce invalid")),
  });
  await expect(
    service.reset({
      password: "ValidNew!Password2026",
      confirmPassword: "ValidNew!Password2026",
    }),
  ).rejects.toThrow();
  expect(auth.updateUser).not.toHaveBeenCalled();
});

function recoveryCodeFixture(proof: string | null, subject = "auth") {
  const { auth, repository, state } = fixture();
  const sessionId = "c9ba6d69-8e7c-4f1f-ac91-cdc4b62b85bb";
  const token = `header.${Buffer.from(JSON.stringify({ sub: subject, session_id: sessionId, amr: [{ method: "otp", timestamp: Math.floor(Date.now() / 1000) }] })).toString("base64url")}.signature`;
  const exchange = vi.fn().mockResolvedValue({
    data: { redirectType: "recovery" },
    error: null,
  });
  Object.assign(auth, {
    exchangeCodeForSession: exchange,
    getSession: vi.fn().mockResolvedValue({
      data: { session: { access_token: token } },
    }),
  });
  repository.context.mockResolvedValue({
    company: { status: "ACTIVE" },
    contact: { status: "ACTIVE" },
  });
  const issue = vi.fn().mockResolvedValue(undefined);
  const verifyCode = vi.fn().mockResolvedValue(proof);
  const service = new VendorAuthService(
    { auth } as unknown as SupabaseClient,
    repository as unknown as VendorRepository,
    "http://127.0.0.1:3000",
    {
      get: async (key) => state.get(key),
      set: async (key, value) => {
        state.set(key, value);
      },
    },
    issue,
    verifyCode,
  );
  return { service, issue, verifyCode, exchange, auth, state, sessionId };
}
it("checks trusted PKCE recovery purpose before exchange and accepts a verified OTP AMR session", async () => {
  const f = recoveryCodeFixture("auth");
  await expect(
    f.service.confirm({ code: "trusted-recovery-code" }),
  ).resolves.toEqual({
    redirectTo: "/vendor/reset-password",
  });
  expect(f.verifyCode).toHaveBeenCalledWith("trusted-recovery-code");
  expect(f.verifyCode.mock.invocationCallOrder[0]).toBeLessThan(
    f.exchange.mock.invocationCallOrder[0]!,
  );
  expect(f.issue).toHaveBeenCalledWith(
    "auth",
    f.sessionId,
    expect.stringMatching(/^[a-f0-9]{64}$/),
  );
});
it("does not trust a PKCE recovery flag when the Auth flow has no recovery proof", async () => {
  const f = recoveryCodeFixture(null);
  await expect(
    f.service.confirm({ code: "ordinary-code" }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(f.issue).not.toHaveBeenCalled();
});
it("binds trusted PKCE purpose to the provider-verified user", async () => {
  const f = recoveryCodeFixture("other-auth");
  await expect(
    f.service.confirm({ code: "other-user-recovery-code" }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(f.issue).not.toHaveBeenCalled();
  expect(f.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
});
it("mixed recovery mechanisms cannot bypass the verified code subject", async () => {
  const f = recoveryCodeFixture("other-auth");
  await expect(
    f.service.confirm({
      code: "other-user-code",
      tokenHash: "a".repeat(64),
      type: "recovery",
    }),
  ).rejects.toBeDefined();
  expect(f.issue).not.toHaveBeenCalled();
});
it("binds trusted PKCE purpose to the session JWT subject as well", async () => {
  const f = recoveryCodeFixture("auth", "other-auth");
  await expect(
    f.service.confirm({ code: "mismatched-session" }),
  ).rejects.toMatchObject({ statusCode: 403 });
  expect(f.issue).not.toHaveBeenCalled();
});
