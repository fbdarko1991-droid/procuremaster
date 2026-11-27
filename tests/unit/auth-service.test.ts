import { it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AuthService } from "@/services/auth-service";
import type { IdentityRepository } from "@/repositories/identity-repository";

function fixture() {
  const auth = {
    signInWithPassword: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: "auth-1" } }, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
    getUser: vi
      .fn()
      .mockResolvedValue({ data: { user: { id: "auth-1" } }, error: null }),
    updateUser: vi.fn().mockResolvedValue({ error: null }),
  };
  const identity = {
    user: {
      id: "7ef3b4ac-6cd3-4857-8e84-e6216c67edab",
      organizationId: "c1dce55f-8402-41d8-bbe7-ce0479332724",
      status: "ACTIVE",
    },
    permissions: [],
  };
  const repo = {
    current: vi.fn().mockResolvedValue(identity),
    recordEvent: vi.fn().mockResolvedValue(undefined),
  };
  const service = new AuthService(
    { auth } as unknown as SupabaseClient,
    repo as unknown as IdentityRepository,
    "https://app.example",
  );
  return { auth, repo, service };
}
it("logs in only provisioned active identities and always selects dashboard", async () => {
  const { service, repo } = fixture();
  await expect(
    service.login({ email: "admin@example.com", password: "password" }),
  ).resolves.toEqual({ redirectTo: "/dashboard" });
  expect(repo.recordEvent).toHaveBeenCalledWith("LOGIN");
});
it("does not return raw provider errors or leave an unprovisioned session", async () => {
  const { service, auth, repo } = fixture();
  auth.signInWithPassword.mockResolvedValueOnce({
    data: { user: { id: "auth-1" } },
    error: { message: "private-sentinel" },
  });
  await expect(
    service.login({ email: "admin@example.com", password: "password" }),
  ).rejects.toThrow("Email or password is incorrect");
  repo.current.mockResolvedValueOnce(null);
  await expect(
    service.login({ email: "admin@example.com", password: "password" }),
  ).rejects.toThrow(expect.objectContaining({ statusCode: 403 }));
  expect(auth.signOut).toHaveBeenCalled();
});
it("password recovery returns the same confirmation on provider rejection", async () => {
  const { service, auth } = fixture();
  const success = await service.forgotPassword({ email: "one@example.com" });
  auth.resetPasswordForEmail.mockResolvedValueOnce({
    error: { message: "not found" },
  });
  expect(await service.forgotPassword({ email: "two@example.com" })).toEqual(
    success,
  );
});
it("distinguishes provider outages from incorrect credentials without leaking details", async () => {
  const { service, auth } = fixture();
  auth.signInWithPassword.mockResolvedValueOnce({
    data: { user: null },
    error: {
      name: "AuthRetryableFetchError",
      status: 0,
      message: "private-sentinel",
    },
  });
  await expect(
    service.login({ email: "admin@example.com", password: "password" }),
  ).rejects.toThrow(expect.objectContaining({ statusCode: 503 }));
});
it("reset requires a verified authenticated user and matching strong passwords", async () => {
  const { service, auth } = fixture();
  await expect(
    service.resetPassword({ password: "weak", confirmPassword: "weak" }),
  ).rejects.toThrow();
  expect(auth.updateUser).not.toHaveBeenCalled();
  await expect(
    service.resetPassword({
      password: "ProcureTest!2026",
      confirmPassword: "ProcureTest!2026",
    }),
  ).resolves.toEqual({ redirectTo: "/login?password=updated" });
  expect(auth.signOut).toHaveBeenCalled();
});
it("logout revokes the session even when application audit persistence fails", async () => {
  const { service, auth, repo } = fixture();
  repo.recordEvent.mockRejectedValueOnce(new Error("unavailable"));
  await expect(service.logout()).rejects.toThrow();
  expect(auth.signOut).toHaveBeenCalled();
});
