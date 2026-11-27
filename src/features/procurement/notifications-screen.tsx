"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  PageHeader,
  ErrorNotice,
  Empty,
  Field,
  Skeleton,
  inputClass,
  secondaryClass,
} from "@/features/identity/ui";
import {
  notificationCategories,
  type InboxNotification,
} from "@/schemas/notifications";
import { safeNotificationHref } from "./validation";
import { useNotificationCount } from "./notification-bell";

const eventTypes = [
  "MESSAGE_RECEIVED",
  "RFP_INVITED",
  "VENDOR_SELECTED",
  "VENDOR_NOT_SELECTED",
  "CONTRACT_CREATED",
  "CONTRACT_RENEWED",
  "PO_COMPLETED",
  "DELIVERY_DELAY",
  "RENEWAL_DECLINED",
  "PERFORMANCE_DELIVERY_RISK",
  "PERFORMANCE_COMPLIANCE_DROP",
  "PERFORMANCE_COMPLIANCE_EXPIRED",
  "PROCUREMENT_CREATED",
  "PROPOSAL_SUBMITTED",
  "APPROVAL_REQUIRED",
  "APPROVAL_REMINDER",
  "APPROVAL_OVERDUE",
  "APPROVAL_REJECTED",
  "VENDOR_SHORTLISTED",
  "CONTRACT_SIGNED",
  "CONTRACT_EXPIRING",
  "PO_GENERATED",
  "INVOICE_UPLOADED",
  "INVOICE_STATUS",
  "INVOICE_PAID",
  "RENEWAL_REMINDER",
  "AI_COMPLETED",
  "AI_FAILED",
  "STATUS_UPDATE",
] as const;

function label(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
}

export function NotificationsScreen({
  actorId,
  vendor = false,
}: {
  actorId: string;
  vendor?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [state, setState] = useState("all");
  const [category, setCategory] = useState("");
  const [eventType, setEventType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const client = useQueryClient();
  const deferredSearch = useDeferredValue(search.trim());
  const path = vendor ? "vendor/notifications" : "notifications";
  const key = vendor ? "vendor-notifications" : "notifications";
  const count = useNotificationCount(actorId, vendor);
  const validDates = !from || !to || from <= to;
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    archived: String(archived),
    state,
    ...(deferredSearch ? { search: deferredSearch } : {}),
    ...(category ? { category } : {}),
    ...(eventType ? { eventType } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
  const query = useQuery({
    queryKey: [key, actorId, params.toString()],
    queryFn: () => api<InboxNotification[]>(path + "?" + params),
    enabled: validDates,
    refetchInterval: 30_000,
  });

  function filter(setValue: (value: string) => void, value: string) {
    setPage(1);
    setValue(value);
  }

  async function update(endpoint: string, actionKey: string) {
    setBusy(actionKey);
    setError("");
    try {
      await api(path + "/" + endpoint, {});
      if (endpoint.endsWith("/archive") || state === "unread") setPage(1);
      await Promise.all([
        client.invalidateQueries({ queryKey: [key, actorId] }),
        client.invalidateQueries({ queryKey: ["procurement-dashboard"] }),
      ]);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to update notifications.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Procurement updates addressed to you."
        metadata={count.data ? count.data.data.unread + " unread" : undefined}
      >
        <Button
          className={secondaryClass}
          disabled={busy !== null || !count.data?.data.unread}
          onClick={() => void update("read-all", "all")}
        >
          {busy === "all" ? "Updating…" : "Mark all as read"}
        </Button>
      </PageHeader>
      <section
        className="mb-6 space-y-5 rounded-xl border bg-white p-6"
        aria-label="Filter notifications"
      >
        <div className="flex flex-wrap gap-3">
          {[false, true].map((history) => (
            <Button
              key={String(history)}
              type="button"
              className={secondaryClass}
              aria-pressed={archived === history}
              onClick={() => {
                setPage(1);
                setArchived(history);
                setState("all");
              }}
            >
              {history ? "Archived" : "Active"}
            </Button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Field id="notification-search" label="Search">
            <input
              id="notification-search"
              className={inputClass}
              type="search"
              maxLength={200}
              value={search}
              onChange={(e) => filter(setSearch, e.target.value)}
            />
          </Field>
          <Field id="notification-category" label="Category">
            <select
              id="notification-category"
              className={inputClass}
              value={category}
              onChange={(e) => filter(setCategory, e.target.value)}
            >
              <option value="">All categories</option>
              {notificationCategories.map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="notification-event-type" label="Event type">
            <select
              id="notification-event-type"
              className={inputClass}
              value={eventType}
              onChange={(e) => filter(setEventType, e.target.value)}
            >
              <option value="">All events</option>
              {eventTypes.map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </select>
          </Field>
          {!archived && (
            <Field id="notification-status" label="Read status">
              <select
                id="notification-status"
                className={inputClass}
                value={state}
                onChange={(e) => filter(setState, e.target.value)}
              >
                <option value="all">All active</option>
                <option value="unread">Unread</option>
                <option value="read">Read</option>
              </select>
            </Field>
          )}
          <Field id="notification-from" label="From date (UTC)">
            <input
              id="notification-from"
              type="date"
              className={inputClass}
              value={from}
              onChange={(e) => filter(setFrom, e.target.value)}
            />
          </Field>
          <Field
            id="notification-to"
            label="Through date (UTC)"
            error={
              validDates
                ? undefined
                : "Choose an end date on or after the start date."
            }
          >
            <input
              id="notification-to"
              type="date"
              className={inputClass}
              value={to}
              onChange={(e) => filter(setTo, e.target.value)}
            />
          </Field>
        </div>
      </section>
      {error ? <ErrorNotice message={error} /> : null}
      {validDates ? (
        <div className="space-y-4">
          {query.isPending ? (
            <Skeleton />
          ) : query.isError ? (
            <ErrorNotice
              message={query.error.message}
              retry={() => void query.refetch()}
            />
          ) : query.data.data.length ? (
            query.data.data.map((item) => {
              const href = safeNotificationHref(item.href, vendor);
              return (
                <article
                  key={item.id}
                  className={`space-y-3 rounded-xl border bg-white p-6 ${item.readAt ? "" : "border-primary"}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold">{item.title}</h2>
                    <div className="flex flex-wrap gap-2 text-xs font-medium">
                      {item.priority === "HIGH" ||
                      item.priority === "CRITICAL" ? (
                        <span className="rounded-full border px-3 py-1">
                          {label(item.priority)} priority
                        </span>
                      ) : null}
                      <span
                        className={`rounded-full px-3 py-1 ${item.readAt ? "bg-muted" : "bg-primary"}`}
                      >
                        {item.archivedAt
                          ? "Archived"
                          : item.readAt
                            ? "Read"
                            : "Unread"}
                      </span>
                    </div>
                  </div>
                  <p>{item.message}</p>
                  <p className="text-xs text-muted-foreground">
                    {label(item.eventType)} ·{" "}
                    <time dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleString()}
                    </time>
                  </p>
                  <div className="flex flex-wrap items-center gap-4">
                    {href !==
                    (vendor ? "/vendor/notifications" : "/notifications") ? (
                      <Link className="font-medium underline" href={href}>
                        Open record
                      </Link>
                    ) : null}
                    {!item.readAt ? (
                      <Button
                        className={secondaryClass}
                        disabled={busy !== null}
                        onClick={() => void update(item.id + "/read", item.id)}
                      >
                        {busy === item.id ? "Updating…" : "Mark as read"}
                      </Button>
                    ) : null}
                    {!item.archivedAt ? (
                      <Button
                        className={secondaryClass}
                        disabled={busy !== null}
                        onClick={() =>
                          void update(
                            item.id + "/archive",
                            "archive-" + item.id,
                          )
                        }
                      >
                        {busy === "archive-" + item.id
                          ? "Archiving…"
                          : "Archive"}
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })
          ) : (
            <Empty
              title="No matching notifications"
              description="New updates appear in Active. Archived updates remain available here."
            />
          )}
        </div>
      ) : null}
      {validDates && (page > 1 || (query.data?.meta?.totalPages ?? 0) > 1) ? (
        <div className="mt-6 flex justify-end gap-3">
          <Button
            className={secondaryClass}
            disabled={page === 1 || query.isFetching}
            onClick={() => setPage((value) => value - 1)}
          >
            Previous
          </Button>
          <Button
            className={secondaryClass}
            disabled={
              page >= (query.data?.meta?.totalPages ?? 1) || query.isFetching
            }
            onClick={() => setPage((value) => value + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </>
  );
}
