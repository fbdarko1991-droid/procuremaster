"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  api,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Skeleton,
} from "@/features/identity/ui";
import {
  ActionForm,
  Pagination,
  Status,
  surface,
  label,
} from "@/features/operations/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import type { Identity } from "@/types/identity";
import type { Contract } from "@/types/operations";
import type { RenewalSummary } from "@/types/performance";
import { Exports, NoRecords } from "./ui";
export function RenewalList({
  identity,
  initialVendorId,
  initialSearch = "",
}: {
  identity: Identity;
  initialVendorId?: string;
  initialSearch?: string;
}) {
  const router = useRouter(),
    manage = identity.permissions.includes("renewals.manage");
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(initialSearch),
    [status, setStatus] = useState(""),
    [before, setBefore] = useState(""),
    [showValue, setShowValue] = useState(true),
    [creating, setCreating] = useState(false);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
    ...(status ? { status } : {}),
    ...(before ? { before } : {}),
    ...(initialVendorId ? { vendorId: initialVendorId } : {}),
  });
  const query = useQuery({
    queryKey: ["performance", "renewals", params.toString()],
    queryFn: () => api<RenewalSummary[]>(`renewals?${params}`),
  });
  const contracts = useQuery({
    queryKey: ["performance", "renewal-contract-choices"],
    queryFn: () =>
      api<Contract[]>(
        "contracts?page=1&pageSize=100&sort=endDate&direction=asc",
      ),
    enabled: manage && creating,
  });
  return (
    <>
      <PageHeader
        title="Contract renewals"
        description="Review expiring agreements, vendor performance and human renewal decisions."
        metadata="90 / 60 / 30 day reminders · explicit Procurement Manager decisions"
      >
        <div className="space-y-4">
          <Exports path="renewals/export" filters={params} />
          {manage ? (
            <button
              type="button"
              className="underline"
              onClick={() => setCreating((v) => !v)}
            >
              {creating ? "Close review setup" : "Start renewal review"}
            </button>
          ) : null}
        </div>
      </PageHeader>
      {creating && manage ? (
        <section className={surface}>
          {contracts.isPending ? (
            <Skeleton />
          ) : contracts.isError ? (
            <ErrorNotice
              message={contracts.error.message}
              retry={() => void contracts.refetch()}
            />
          ) : (
            <ActionForm
              title="Start renewal review"
              path="renewals"
              idempotent
              fields={[
                {
                  name: "contractId",
                  label: "Contract",
                  type: "select",
                  required: true,
                  options: contracts.data.data.map((c) => ({
                    value: c.id,
                    label: `${c.code} · ${c.title} · ends ${c.endDate}`,
                  })),
                },
              ]}
              onSuccess={(r) =>
                router.push(`/renewals/${(r as RenewalSummary).id}`)
              }
            />
          )}
        </section>
      ) : null}
      <section className={surface}>
        <div className="grid gap-6 md:grid-cols-4">
          <Field id="renewal-search" label="Search renewals">
            <input
              id="renewal-search"
              className={inputClass}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </Field>
          <Field id="renewal-status" label="Status">
            <select
              id="renewal-status"
              className={inputClass}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {[
                "UPCOMING",
                "IN_REVIEW",
                "REVIEW_LATER",
                "RENEWED",
                "NOT_RENEWED",
                "EXPIRED",
              ].map((v) => (
                <option key={v} value={v}>
                  {label(v)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="renewal-before" label="Contract ends before">
            <input
              id="renewal-before"
              type="date"
              className={inputClass}
              value={before}
              onChange={(e) => {
                setBefore(e.target.value);
                setPage(1);
              }}
            />
          </Field>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={showValue}
              onChange={(e) => setShowValue(e.target.checked)}
            />
            Show contract value
          </label>
        </div>
        {query.isPending ? (
          <Skeleton />
        ) : query.isError ? (
          <ErrorNotice
            message={query.error.message}
            retry={() => void query.refetch()}
          />
        ) : query.data.data.length ? (
          <>
            <RecordsTable
              items={query.data.data}
              onSelect={(r) => router.push(`/renewals/${r.id}`)}
              columns={[
                {
                  key: "contract",
                  title: "Renewal review",
                  render: (r) => (
                    <Link className="underline" href={`/renewals/${r.id}`}>
                      {r.contractCode} · {r.title}
                    </Link>
                  ),
                },
                { key: "vendor", title: "Vendor", render: (r) => r.vendorName },
                {
                  key: "end",
                  title: "Original end date",
                  render: (r) => r.endDate,
                },
                {
                  key: "status",
                  title: "Status",
                  render: (r) => (
                    <div>
                      <Status value={r.status} />
                      {!r.currentTerm ? (
                        <p className="text-xs text-muted-foreground">
                          Previous term
                        </p>
                      ) : null}
                    </div>
                  ),
                },
                {
                  key: "later",
                  title: "Review scheduled",
                  render: (r) => r.reviewLaterOn ?? "—",
                },
                ...(showValue
                  ? [
                      {
                        key: "value",
                        title: "Contract value",
                        render: (r: RenewalSummary) =>
                          `${r.currencyCode} ${r.value}`,
                      },
                    ]
                  : []),
              ]}
            />
            <Pagination
              page={page}
              pages={query.data.meta?.totalPages ?? 1}
              onChange={setPage}
            />
          </>
        ) : (
          <NoRecords>
            No renewal reviews match these filters. Procurement Managers can
            start a review from an eligible contract.
          </NoRecords>
        )}
      </section>
    </>
  );
}
