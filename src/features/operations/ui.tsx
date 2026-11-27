"use client";
import { useRef, useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  ErrorNotice,
  Field,
  inputClass,
  secondaryClass,
} from "@/features/identity/ui";
import type { OperationEvent } from "@/types/operations";
import { OperationIntent } from "./operation-intent";

export const surface = "space-y-6 rounded-xl border bg-white p-6";
export function label(value: string) {
  return value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
}
export function Status({ value }: { value: string }) {
  const color = [
    "ACTIVE",
    "ACKNOWLEDGED",
    "COMPLETED",
    "COMPLIANT",
    "APPROVED",
    "PAID",
    "ACCEPTED",
  ].includes(value)
    ? "border-success/30 bg-success/10 text-foreground"
    : ["FAILED", "REJECTED", "TERMINATED", "EXPIRED"].includes(value)
      ? "border-destructive/30 bg-destructive/10 text-foreground"
      : [
            "EXPIRING_SOON",
            "NEEDS_REVIEW",
            "INCOMPLETE",
            "PENDING",
            "PENDING_SIGNATURE",
            "OVERRIDDEN",
          ].includes(value)
        ? "border-warning/30 bg-warning/10 text-foreground"
        : "border-border bg-muted";
  return (
    <span
      className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${color}`}
    >
      {label(value)}
    </span>
  );
}
export function Timeline({ items }: { items: OperationEvent[] }) {
  return (
    <section className={surface}>
      <h2 className="text-xl font-semibold">Activity timeline</h2>
      {items.length ? (
        <ol className="space-y-6">
          {items.map((e) => (
            <li key={e.id}>
              <p className="font-medium">{e.description}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {e.actorName} · {new Date(e.createdAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ol>
      ) : (
        <p>No activity recorded.</p>
      )}
    </section>
  );
}
export function Facts({ children }: { children: ReactNode }) {
  return <dl className="grid gap-6 md:grid-cols-2">{children}</dl>;
}
export function Fact({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="mt-2 whitespace-pre-wrap font-medium">
        {children === null || children === undefined || children === ""
          ? "—"
          : children}
      </dd>
    </div>
  );
}
export type FormField = {
  name: string;
  label: string;
  required?: boolean;
  type?:
    | "text"
    | "date"
    | "datetime-local"
    | "decimal"
    | "textarea"
    | "select"
    | "number";
  options?: { value: string; label: string }[];
  value?: string;
  min?: string;
  max?: string;
  hint?: string;
};
export function ActionForm({
  title,
  path,
  fields = [],
  base = {},
  method = "POST",
  idempotent = false,
  onSuccess,
  children,
}: {
  title: string;
  path: string;
  fields?: FormField[];
  base?: Record<string, unknown>;
  method?: string;
  idempotent?: boolean;
  onSuccess?: (data: unknown) => void;
  children?: ReactNode;
}) {
  const cache = useQueryClient();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<Record<string, string>>({
    mode: "onChange",
    defaultValues: Object.fromEntries(
      fields.map((f) => [f.name, f.value ?? ""]),
    ),
  });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [uncertain, setUncertain] = useState(false),
    [done, setDone] = useState(false);
  const request = useRef(new OperationIntent());
  async function send(values: Record<string, string>) {
    setBusy(true);
    setError("");
    setDone(false);
    try {
      const result = await api<unknown>(
        path,
        request.current.prepare(base, values, fields, idempotent),
        method,
      );
      request.current.clear();
      setUncertain(false);
      setDone(true);
      await cache.invalidateQueries();
      onSuccess?.(result.data);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to confirm this action.",
      );
      if (!(e instanceof ApiRequestError) || e.status >= 500)
        setUncertain(true);
      else {
        request.current.clear();
        setUncertain(false);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      noValidate
      className="max-w-4xl space-y-6"
      onSubmit={(event) => {
        void handleSubmit(send)(event);
      }}
    >
      {children}
      {error ? <ErrorNotice message={error} /> : null}
      {uncertain ? (
        <p role="status">
          The outcome is unconfirmed. Retry the recorded request to confirm it
          before making another change.
        </p>
      ) : null}
      {done ? (
        <p role="status" className="rounded-lg border border-success p-4">
          {title} recorded.
        </p>
      ) : null}
      <fieldset disabled={busy || uncertain} className="space-y-6">
        {fields.map((f) => (
          <Field
            key={f.name}
            id={`${path}-${f.name}`}
            label={f.label}
            required={f.required}
            error={errors[f.name]?.message}
          >
            <>
              {f.type === "textarea" ? (
                <textarea
                  id={`${path}-${f.name}`}
                  rows={5}
                  className={`${inputClass} h-auto py-3`}
                  {...register(f.name, {
                    required: f.required
                      ? `Enter ${f.label.toLowerCase()}.`
                      : false,
                    maxLength: {
                      value: 10000,
                      message: "Use at most 10,000 characters.",
                    },
                    validate: (v) =>
                      !f.required || !!v.trim() || "Enter a value.",
                  })}
                />
              ) : f.type === "select" ? (
                <select
                  id={`${path}-${f.name}`}
                  className={inputClass}
                  {...register(f.name, {
                    required: f.required ? "Select an option." : false,
                  })}
                >
                  <option value="">Select an option</option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`${path}-${f.name}`}
                  type={f.type === "decimal" ? "text" : (f.type ?? "text")}
                  inputMode={f.type === "decimal" ? "decimal" : undefined}
                  min={f.min}
                  max={f.max}
                  className={inputClass}
                  {...register(f.name, {
                    required: f.required
                      ? `Enter ${f.label.toLowerCase()}.`
                      : false,
                    validate: (v) =>
                      !v ||
                      (f.type === "date"
                        ? f.name === "endDate" && getValues("startDate")
                          ? v > (getValues("startDate") ?? "") ||
                            "End date must follow the start date."
                          : f.name === "dueDate" && getValues("invoiceDate")
                            ? v >= (getValues("invoiceDate") ?? "") ||
                              "Due date cannot precede the invoice date."
                            : f.name === "renewedEndDate" && f.min
                              ? v > f.min ||
                                "Renewed end date must be later than the current end date."
                              : true
                        : f.type === "decimal"
                          ? (/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(v) &&
                              /[1-9]/.test(v)) ||
                            "Enter a positive exact decimal amount with at most two decimal places."
                          : f.name === "currencyCode"
                            ? /^[A-Z]{3}$/.test(v) ||
                              "Use a three-letter uppercase currency code."
                            : true),
                    ...(f.type === "number"
                      ? {
                          min: {
                            value: Number(f.min ?? 0),
                            message: `Minimum ${f.min ?? 0}.`,
                          },
                          max: {
                            value: Number(f.max ?? 100),
                            message: `Maximum ${f.max ?? 100}.`,
                          },
                        }
                      : {}),
                  })}
                />
              )}{" "}
              {f.hint ? (
                <p className="text-xs text-muted-foreground">{f.hint}</p>
              ) : null}
            </>
          </Field>
        ))}
      </fieldset>
      <Button type="submit" disabled={busy}>
        {busy ? "Recording…" : uncertain ? "Retry recorded request" : title}
      </Button>
    </form>
  );
}
export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: string[];
  active: string;
  onChange: (tab: string) => void;
}) {
  return (
    <div role="tablist" className="mb-6 flex flex-wrap gap-2 border-b">
      {tabs.map((tab) => (
        <Button
          key={tab}
          role="tab"
          aria-selected={tab === active}
          type="button"
          className={
            tab === active
              ? "rounded-b-none"
              : "rounded-b-none border-transparent bg-white text-foreground"
          }
          onClick={() => onChange(tab)}
        >
          {tab}
        </Button>
      ))}
    </div>
  );
}
export function Pagination({
  page,
  pages,
  onChange,
}: {
  page: number;
  pages: number;
  onChange: (p: number) => void;
}) {
  return (
    <div className="mt-6 flex items-center justify-end gap-4">
      <Button
        type="button"
        className={secondaryClass}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </Button>
      <span>
        Page {page} of {pages}
      </span>
      <Button
        type="button"
        className={secondaryClass}
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}
