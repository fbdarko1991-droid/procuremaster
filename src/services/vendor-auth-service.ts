import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { assertAuthAvailable } from "@/lib/auth/provider-errors";
import { consumeAuthAttempt } from "@/lib/auth/rate-limit";
import { loginSchema, forgotPasswordSchema } from "@/schemas/identity";
import { vendorConfirmSchema, vendorPasswordSchema } from "@/schemas/vendor";
import {
  activationResult,
  okResult,
  vendorIdentityResult,
  type VendorRepository,
} from "@/repositories/vendor-repository";
export interface VendorFlowState {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<unknown>;
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export class VendorAuthService {
  constructor(
    private readonly client: SupabaseClient,
    private readonly repository: VendorRepository,
    private readonly appUrl: string,
    private readonly flow: VendorFlowState,
    private readonly issueRecovery?: (
      authId: string,
      sessionId: string,
      nonceDigest: string,
    ) => Promise<void>,
    private readonly verifyRecoveryCode?: (
      code: string,
    ) => Promise<string | null>,
  ) {}
  private async provider() {
    const { data, error } = await this.client.auth.getUser();
    assertAuthAvailable(error);
    if (error || !data.user)
      throw new AppError(
        "UNAUTHORIZED",
        "Please use a fresh vendor confirmation link.",
        401,
      );
    return data.user;
  }
  async login(input: unknown) {
    const data = loginSchema.parse(input);
    consumeAuthAttempt(`vendor:${digest(data.email)}`);
    const result = await this.client.auth.signInWithPassword(data);
    assertAuthAvailable(result.error);
    if (result.error || !result.data.user)
      throw new AppError(
        "UNAUTHORIZED",
        "Email or password is incorrect.",
        401,
      );
    const identity = await this.repository.context();
    if (
      !identity ||
      identity.contact.status !== "ACTIVE" ||
      !["INVITED", "ACTIVE"].includes(identity.company.status)
    ) {
      await this.client.auth.signOut({ scope: "local" });
      throw new AppError(
        "FORBIDDEN",
        "This account cannot access the vendor portal. Contact the procurement team.",
        403,
      );
    }
    await this.repository.call("auth.event", { type: "LOGIN" }, okResult);
    return { redirectTo: "/vendor/dashboard" };
  }
  async logout() {
    try {
      const identity = await this.repository.context();
      if (identity)
        await this.repository.call("auth.event", { type: "LOGOUT" }, okResult);
    } finally {
      await this.client.auth.signOut({ scope: "local" });
      for (const key of ["invitation", "claim", "recovery"])
        await this.flow.set(key, "");
    }
    return { redirectTo: "/vendor/login" };
  }
  async forgot(input: unknown) {
    const data = forgotPasswordSchema.parse(input);
    consumeAuthAttempt(`vendor-recovery:${digest(data.email)}`);
    await this.client.auth.resetPasswordForEmail(data.email, {
      redirectTo: new URL(
        "/vendor/auth/callback?type=recovery",
        this.appUrl,
      ).toString(),
    });
    return {
      message:
        "If this email is registered, password reset instructions will be sent.",
    };
  }
  async confirm(input: unknown) {
    const data = vendorConfirmSchema.parse(input);
    let error: unknown;
    let verifiedRecovery = false;
    let verifiedDirectRecovery = false;
    let recoveryCodeAuthId: string | null = null;
    if (data.accessToken && data.refreshToken) {
      if (!data.invitationToken)
        throw new AppError(
          "FORBIDDEN",
          "Use a fresh password recovery link in the browser that requested it.",
          403,
        );
      ({ error } = await this.client.auth.setSession({
        access_token: data.accessToken,
        refresh_token: data.refreshToken,
      }));
    } else if (data.code) {
      // Auth consumes flow_state during exchange; read its trusted purpose first.
      recoveryCodeAuthId = this.verifyRecoveryCode
        ? await this.verifyRecoveryCode(data.code)
        : null;
      const result = await this.client.auth.exchangeCodeForSession(
        data.code,
        data.flowId ? { flowId: data.flowId } : undefined,
      );
      error = result.error;
      verifiedRecovery = !error && recoveryCodeAuthId !== null;
    } else if (data.tokenHash && data.type) {
      ({ error } = await this.client.auth.verifyOtp({
        token_hash: data.tokenHash,
        type: data.type,
      }));
      verifiedRecovery = !error && data.type === "recovery";
      verifiedDirectRecovery = verifiedRecovery;
    }
    if (error)
      throw new AppError(
        "FORBIDDEN",
        "This confirmation link is invalid or expired. Request a fresh link.",
        403,
      );
    const user = await this.provider();
    try {
      if (data.invitationToken) {
        await this.repository.call(
          "activation.context",
          { invitationDigest: digest(data.invitationToken) },
          activationResult,
        );
        await this.flow.set("invitation", data.invitationToken);
        await this.flow.set("claim", "");
        return { redirectTo: "/vendor/activate" };
      }
      if (verifiedRecovery) {
        const identity = await this.repository.context();
        if (
          !identity ||
          identity.contact.status !== "ACTIVE" ||
          !["INVITED", "ACTIVE"].includes(identity.company.status)
        )
          throw new AppError(
            "FORBIDDEN",
            "This account cannot use vendor recovery.",
            403,
          );
        const { data: sessionData } = await this.client.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        let sessionId: string;
        try {
          // getUser verified this session first; claims bind purpose/session, never replace signature verification.
          const claims = z
            .object({
              sub: z.string(),
              session_id: z.uuid(),
              amr: z
                .array(z.object({ method: z.string(), timestamp: z.number() }))
                .max(30),
            })
            .parse(
              JSON.parse(
                Buffer.from(accessToken!.split(".")[1]!, "base64url").toString(
                  "utf8",
                ),
              ),
            );
          // Auth's OTP verification or its pre-exchange flow row proves purpose.
          // SDK redirectType/cookies and AMR=otp do not prove recovery by themselves.
          if (
            claims.sub !== user.id ||
            (!verifiedDirectRecovery &&
              (!recoveryCodeAuthId || recoveryCodeAuthId !== user.id))
          )
            throw new Error("Recovery proof required");
          sessionId = claims.session_id;
        } catch {
          throw new AppError("FORBIDDEN", "Use a fresh recovery link.", 403);
        }
        if (!this.issueRecovery)
          throw new AppError(
            "INTERNAL_SERVER_ERROR",
            "Recovery is temporarily unavailable.",
            503,
          );
        const nonce = randomBytes(32).toString("base64url");
        await this.issueRecovery(user.id, sessionId, digest(nonce));
        await this.flow.set("recovery", nonce);
        return { redirectTo: "/vendor/reset-password" };
      }
      throw new AppError(
        "FORBIDDEN",
        "Use the vendor invitation or recovery link supplied to you.",
        403,
      );
    } catch (reason) {
      await this.client.auth.signOut({ scope: "local" });
      throw reason;
    }
  }
  async activationContext() {
    await this.provider();
    const token = await this.flow.get("invitation");
    if (!token)
      throw new AppError(
        "FORBIDDEN",
        "Use a fresh vendor invitation link.",
        403,
      );
    return this.repository.call(
      "activation.context",
      { invitationDigest: digest(token) },
      activationResult,
    );
  }
  async activate(input: unknown) {
    const data = vendorPasswordSchema.parse(input);
    await this.provider();
    let claim = await this.flow.get("claim");
    if (!claim) {
      const token = await this.flow.get("invitation");
      if (!token)
        throw new AppError(
          "FORBIDDEN",
          "Use a fresh vendor invitation link.",
          403,
        );
      const result = await this.repository.call(
        "activation.claim",
        { invitationDigest: digest(token) },
        z.object({ claimId: z.uuid() }),
      );
      claim = result.claimId;
      await this.flow.set("claim", claim);
    }
    const updated = await this.client.auth.updateUser({
      password: data.password,
    });
    assertAuthAvailable(updated.error);
    if (updated.error)
      throw new AppError(
        "VALIDATION_ERROR",
        "The password could not be set. Check its requirements and retry.",
        400,
      );
    const finished = await this.repository.call(
      "activation.finish",
      { claimId: claim },
      z.object({ identity: vendorIdentityResult }),
    );
    await this.flow.set("invitation", "");
    await this.flow.set("claim", "");
    return {
      redirectTo: finished.identity.onboardingComplete
        ? "/vendor/dashboard"
        : "/vendor/profile",
    };
  }
  async reset(input: unknown) {
    const data = vendorPasswordSchema.parse(input);
    await this.provider();
    const nonce = await this.flow.get("recovery");
    if (!nonce)
      throw new AppError(
        "FORBIDDEN",
        "Use a fresh password recovery link.",
        403,
      );
    const identity = await this.repository.context();
    if (!identity || identity.contact.status !== "ACTIVE")
      throw new AppError(
        "FORBIDDEN",
        "This account cannot reset a vendor password.",
        403,
      );
    await this.repository.rpc("vendor_recovery_consume", {
      p_digest: digest(nonce),
    });
    await this.flow.set("recovery", "");
    const updated = await this.client.auth.updateUser({
      password: data.password,
    });
    assertAuthAvailable(updated.error);
    if (updated.error)
      throw new AppError(
        "VALIDATION_ERROR",
        "The password could not be changed. Request a fresh recovery link.",
        400,
      );
    await this.repository.call(
      "auth.event",
      { type: "PASSWORD_RESET" },
      okResult,
    );
    await this.client.auth.signOut({ scope: "local" });
    return { redirectTo: "/vendor/login?password=updated" };
  }
}
