"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";

export const inputClass =
  "h-12 w-full rounded-lg border bg-white px-4 text-sm outline-none focus:border-foreground focus:ring-2 focus:ring-primary disabled:bg-muted";
export const secondaryClass = "border bg-white text-foreground";
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = "POST",
): Promise<{
  data: T;
  meta?: {
    totalRecords?: number;
    totalPages?: number;
    page?: number;
    pageSize?: number;
  };
}> {
  const response = await fetch(
    `/api/v1/${path}`,
    body === undefined
      ? { cache: "no-store" }
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const result = await response.json();
  if (!response.ok || !result.success)
    throw new ApiRequestError(
      result.error?.message ??
        "Unable to complete this request. Please try again.",
      response.status,
    );
  return result;
}
export function Field({
  label,
  id,
  error,
  children,
  required,
}: {
  label: string;
  id: string;
  error?: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-medium">
        {label}
        {required ? (
          <span aria-hidden="true" className="text-destructive">
            {" "}
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
export function ErrorNotice({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-destructive/30 bg-destructive/10 p-4"
    >
      <p>{message}</p>
      {retry ? (
        <Button className={`${secondaryClass} mt-4`} onClick={retry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
export function Skeleton() {
  return (
    <div role="status" aria-label="Loading records" className="space-y-4 p-6">
      {[1, 2, 3, 4].map((n) => (
        <div key={n} className="h-12 animate-pulse rounded-lg bg-muted" />
      ))}
      <span className="sr-only">Loading records</span>
    </div>
  );
}
export function Empty({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-4 p-12 text-center">
      <UsersRound
        className="mx-auto size-8 text-muted-foreground"
        aria-hidden="true"
      />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-muted-foreground">{description}</p>
      {children}
    </div>
  );
}
export function PageHeader({
  title,
  description,
  metadata,
  children,
}: {
  title: string;
  description: string;
  metadata?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
        {metadata ? (
          <p className="text-xs font-medium text-muted-foreground">
            {metadata}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}
export function Panel({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const node = ref.current;
    node?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab" && node) {
        const items = node.querySelectorAll<HTMLElement>(
          "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]",
        );
        const first = items[0],
          last = items[items.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === node)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handler);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handler);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 bg-black/30"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="panel-title"
        className="absolute inset-y-0 right-0 w-full overflow-y-auto border-l bg-white p-8 shadow-sm outline-none md:w-1/2"
      >
        <div className="mb-8 flex items-center justify-between gap-4">
          <h2 id="panel-title" className="text-2xl font-semibold">
            {title}
          </h2>
          <Button
            className={`${secondaryClass} px-4`}
            aria-label="Close panel"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
