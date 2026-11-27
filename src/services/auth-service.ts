import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from "@/schemas/identity";
import type { IdentityRepository } from "@/repositories/identity-repository";
import { assertAuthAvailable } from "@/lib/auth/provider-errors";

export class AuthService {
  constructor(
    private readonly client: SupabaseClient,
    private readonly repository: IdentityRepository,
    private readonly appUrl: string,
  ) {}
  async login(input: unknown) {
    const credentials = loginSchema.parse(input);
    const { error } = await this.client.auth.signInWithPassword(credentials);
    assertAuthAvailable(error);
    if (error)
      throw new AppError(
        "UNAUTHORIZED",
        "Email or password is incorrect. Please try again.",
        401,
      );
    try {
      const identity = await this.repository.current();
      if (!identity || identity.user.status !== "ACTIVE")
        throw new AppError(
          "FORBIDDEN",
          "Your account does not have access to this workspace. Contact your administrator.",
          403,
        );
      await this.repository.recordEvent("LOGIN");
    } catch (error) {
      await this.client.auth.signOut({ scope: "local" });
      throw error;
    }
    return { redirectTo: "/dashboard" };
  }
  async logout() {
    try {
      await this.repository.recordEvent("LOGOUT");
    } finally {
      await this.client.auth.signOut({ scope: "local" });
    }
    return { redirectTo: "/login" };
  }
  async forgotPassword(input: unknown) {
    const { email } = forgotPasswordSchema.parse(input);
    await this.client.auth.resetPasswordForEmail(email, {
      redirectTo: new URL(
        "/auth/callback?next=/reset-password",
        this.appUrl,
      ).toString(),
    });
    return {
      message:
        "If an account exists for this email, you will receive a password reset link.",
    };
  }
  async resetPassword(input: unknown) {
    const { password } = resetPasswordSchema.parse(input);
    const { data, error } = await this.client.auth.getUser();
    assertAuthAvailable(error);
    if (error || !data.user)
      throw new AppError(
        "UNAUTHORIZED",
        "This password reset link has expired. Request a new link.",
        401,
      );
    const identity = await this.repository.current();
    if (!identity || identity.user.status !== "ACTIVE")
      throw new AppError(
        "FORBIDDEN",
        "This account cannot access the workspace. Contact your administrator.",
        403,
      );
    const result = await this.client.auth.updateUser({ password });
    if (result.error)
      throw new AppError(
        "VALIDATION_ERROR",
        "The password could not be updated. Use a different password or request a new link.",
        400,
      );
    try {
      await this.repository.recordEvent("PASSWORD_RESET");
    } finally {
      await this.client.auth.signOut({ scope: "local" });
    }
    return { redirectTo: "/login?password=updated" };
  }
}
