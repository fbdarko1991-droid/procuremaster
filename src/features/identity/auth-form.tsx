"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { api, Field, ErrorNotice, inputClass } from "./ui";
import { emailCheck, passwordCheck } from "./validation";
type Values = { email: string; password: string; confirmPassword: string };
export function AuthForm({
  mode,
  updated = false,
}: {
  mode: "login" | "forgot-password" | "reset-password";
  updated?: boolean;
}) {
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const router = useRouter();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ mode: "onChange" });
  const title =
    mode === "login"
      ? "Sign in to ProcureMaster"
      : mode === "forgot-password"
        ? "Reset your password"
        : "Choose a new password";
  return (
    <section className="max-w-[900px] space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Your procurement workspace
        </p>
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-muted-foreground">
          {mode === "login"
            ? "Use your work account to access your organization."
            : mode === "forgot-password"
              ? "Enter your work email to request a secure reset link."
              : "Set a strong password to protect your work account."}
        </p>
      </div>
      <div className="max-w-[480px] rounded-xl border bg-white p-8 shadow-sm">
        {updated ? (
          <p
            role="status"
            className="mb-6 rounded-lg border border-success/30 bg-success/10 p-4"
          >
            Your password has been updated. Sign in with your new password.
          </p>
        ) : null}
        {sent ? (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Check your email</h2>
            <p role="status">
              If an account exists for that email, you will receive a password
              reset link.
            </p>
            <Link className="inline-block font-medium underline" href="/login">
              Return to sign in
            </Link>
          </div>
        ) : (
          <form
            noValidate
            onSubmit={handleSubmit(async (values) => {
              setError("");
              try {
                await api(
                  `auth/${mode}`,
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
                else
                  router.replace(
                    mode === "login" ? "/dashboard" : "/login?password=updated",
                  );
                router.refresh();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Please try again.");
              }
            })}
            className="space-y-6"
          >
            {error ? <ErrorNotice message={error} /> : null}
            {mode !== "reset-password" ? (
              <Field
                label="Work email"
                id="email"
                required
                error={errors.email?.message}
              >
                <input
                  id="email"
                  aria-required="true"
                  type="email"
                  autoComplete="username"
                  className={inputClass}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  {...register("email", { validate: emailCheck })}
                />
              </Field>
            ) : null}
            {mode !== "forgot-password" ? (
              <Field
                label={mode === "login" ? "Password" : "New password"}
                id="password"
                required
                error={errors.password?.message}
              >
                <input
                  id="password"
                  aria-required="true"
                  type="password"
                  autoComplete={
                    mode === "login" ? "current-password" : "new-password"
                  }
                  className={inputClass}
                  aria-invalid={!!errors.password}
                  aria-describedby={
                    errors.password
                      ? "password-error"
                      : mode === "reset-password"
                        ? "password-help"
                        : undefined
                  }
                  {...register("password", {
                    validate:
                      mode === "login"
                        ? (value) => !!value || "Enter your password."
                        : passwordCheck,
                  })}
                />
                {mode === "reset-password" ? (
                  <p
                    id="password-help"
                    className="text-xs text-muted-foreground"
                  >
                    At least 12 characters, uppercase, lowercase, number and
                    special character.
                  </p>
                ) : null}
              </Field>
            ) : null}
            {mode === "reset-password" ? (
              <Field
                label="Confirm new password"
                id="confirmPassword"
                required
                error={errors.confirmPassword?.message}
              >
                <input
                  id="confirmPassword"
                  aria-required="true"
                  type="password"
                  autoComplete="new-password"
                  className={inputClass}
                  aria-invalid={!!errors.confirmPassword}
                  aria-describedby={
                    errors.confirmPassword ? "confirmPassword-error" : undefined
                  }
                  {...register("confirmPassword", {
                    validate: (value) =>
                      value === getValues("password") ||
                      "Passwords must match.",
                  })}
                />
              </Field>
            ) : null}
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting
                ? "Please wait…"
                : mode === "login"
                  ? "Sign in"
                  : mode === "forgot-password"
                    ? "Send reset link"
                    : "Update password"}
            </Button>
            <Link
              href={mode === "login" ? "/forgot-password" : "/login"}
              className="block text-center font-medium underline"
            >
              {mode === "login" ? "Forgot password?" : "Return to sign in"}
            </Link>
          </form>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Access is managed by your organization’s administrator.
      </p>
    </section>
  );
}
