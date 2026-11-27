"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  Field,
  ErrorNotice,
  inputClass,
  Skeleton,
} from "@/features/identity/ui";
import { emailCheck, passwordCheck } from "@/features/identity/validation";
import type { ActivationContext } from "@/types/vendor";
type Mode = "login" | "forgot-password" | "reset-password" | "activate";
type Values = { email: string; password: string; confirmPassword: string };
export function VendorAuth({
  mode,
  unavailable = false,
}: {
  mode: Mode;
  unavailable?: boolean;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [error, setError] = useState(
    unavailable
      ? "Vendor access is unavailable for this account. Contact your procurement team."
      : "",
  );
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ mode: "onChange" });
  const context = useQuery({
    queryKey: ["vendor-activation-context"],
    queryFn: () => api<ActivationContext>("vendor/auth/activation-context"),
    enabled: mode === "activate",
    retry: false,
  });
  const passwordMode = mode === "activate" || mode === "reset-password";
  const title =
    mode === "login"
      ? "Vendor sign in"
      : mode === "forgot-password"
        ? "Reset your password"
        : mode === "activate"
          ? "Activate your vendor account"
          : "Choose a new password";
  return (
    <div className="mx-auto max-w-lg space-y-6 px-6 py-16">
      <Link href="/vendor/login" className="text-xl font-bold">
        ProcureMaster · Vendor portal
      </Link>
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-muted-foreground">
        {mode === "login"
          ? "Sign in with your invited vendor account."
          : "Use a secure password to protect your vendor account."}
      </p>
      <div className="rounded-xl border bg-white p-8">
        {context.isFetching && mode === "activate" ? (
          <Skeleton />
        ) : context.isError && mode === "activate" ? (
          <ErrorNotice message={context.error.message} />
        ) : sent ? (
          <div role="status" className="space-y-4">
            <p>
              If an eligible account exists for that email, you will receive a
              reset link.
            </p>
            <Link href="/vendor/login" className="underline">
              Return to sign in
            </Link>
          </div>
        ) : (
          <form
            className="space-y-6"
            noValidate
            onSubmit={handleSubmit(async (values) => {
              setError("");
              try {
                await api(
                  `vendor/auth/${mode}`,
                  mode === "forgot-password"
                    ? { email: values.email }
                    : mode === "login"
                      ? { email: values.email, password: values.password }
                      : {
                          password: values.password,
                          confirmPassword: values.confirmPassword,
                        },
                );
                if (mode === "forgot-password") setSent(true);
                else {
                  queryClient.removeQueries({
                    predicate: (query) =>
                      String(query.queryKey[0]).startsWith("vendor-") ||
                      String(query.queryKey[1]).startsWith("vendor/"),
                  });
                  router.replace(
                    mode === "activate"
                      ? "/vendor/profile"
                      : mode === "reset-password"
                        ? "/vendor/login"
                        : "/vendor/dashboard",
                  );
                  router.refresh();
                }
              } catch (e) {
                setError(e instanceof Error ? e.message : "Please try again.");
              }
            })}
          >
            {context.data ? (
              <p>
                Activate access for {context.data.data.firstName}{" "}
                {context.data.data.lastName} at {context.data.data.companyName}{" "}
                ({context.data.data.email}).
              </p>
            ) : null}
            {error ? <ErrorNotice message={error} /> : null}
            {!passwordMode ? (
              <Field
                label="Email"
                id="email"
                error={errors.email?.message}
                required
              >
                <input
                  id="email"
                  type="email"
                  autoComplete="username"
                  className={inputClass}
                  {...register("email", { validate: emailCheck })}
                />
              </Field>
            ) : null}
            {mode !== "forgot-password" ? (
              <Field
                label="Password"
                id="password"
                error={errors.password?.message}
                required
              >
                <input
                  id="password"
                  type="password"
                  autoComplete={
                    passwordMode ? "new-password" : "current-password"
                  }
                  className={inputClass}
                  {...register("password", {
                    validate: passwordMode
                      ? passwordCheck
                      : (value) => !!value || "Enter your password.",
                  })}
                />
                {passwordMode ? (
                  <p className="text-xs text-muted-foreground">
                    At least 12 characters, uppercase, lowercase, number and
                    special character.
                  </p>
                ) : null}
              </Field>
            ) : null}
            {passwordMode ? (
              <Field
                label="Confirm password"
                id="confirmPassword"
                error={errors.confirmPassword?.message}
                required
              >
                <input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  className={inputClass}
                  {...register("confirmPassword", {
                    validate: (value) =>
                      value === getValues("password") ||
                      "Passwords must match.",
                  })}
                />
              </Field>
            ) : null}
            <Button type="submit" disabled={isSubmitting} className="w-full">
              {isSubmitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : mode === "forgot-password"
                    ? "Send reset link"
                    : mode === "activate"
                      ? "Activate account"
                      : "Update password"}
            </Button>
            <Link
              className="block underline"
              href={
                mode === "login" ? "/vendor/forgot-password" : "/vendor/login"
              }
            >
              {mode === "login" ? "Forgot password?" : "Return to sign in"}
            </Link>
          </form>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Vendor access is by invitation from your procurement team.
      </p>
    </div>
  );
}
export function VendorCallback() {
  const started = useRef(false);
  const [error, setError] = useState("");
  const router = useRouter();
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const query = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    window.history.replaceState(null, "", window.location.pathname);
    const invitationToken = query.get("invitation") ?? undefined;
    const body = hash.get("access_token")
      ? {
          accessToken: hash.get("access_token"),
          refreshToken: hash.get("refresh_token"),
          invitationToken,
          type: hash.get("type") ?? undefined,
        }
      : query.get("code")
        ? {
            code: query.get("code"),
            flowId:
              query.get("sb_flow_id") ?? query.get("flow_id") ?? undefined,
            invitationToken,
          }
        : {
            tokenHash: query.get("token_hash"),
            type: query.get("type") ?? undefined,
            invitationToken,
          };
    void api<{ redirectTo: string }>("vendor/auth/confirm", body)
      .then((result) => {
        if (
          !["/vendor/activate", "/vendor/reset-password"].includes(
            result.data.redirectTo,
          )
        )
          throw new Error("Invalid confirmation destination.");
        router.replace(result.data.redirectTo);
        router.refresh();
      })
      .catch((e) =>
        setError(
          e instanceof Error ? e.message : "Unable to confirm your account.",
        ),
      );
  }, [router]);
  return (
    <div className="mx-auto max-w-lg space-y-6 px-6 py-16">
      <h1 className="text-3xl font-bold">Confirming vendor access</h1>
      {error ? (
        <>
          <ErrorNotice message={error} />
          <Link href="/vendor/login" className="underline">
            Return to sign in
          </Link>
        </>
      ) : (
        <p role="status">Verifying your secure link…</p>
      )}
    </div>
  );
}
