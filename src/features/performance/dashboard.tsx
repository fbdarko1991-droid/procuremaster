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
import { RecordsTable } from "@/features/procurement/records-table";
import { Pagination, label, surface } from "@/features/operations/ui";
import type { Identity } from "@/types/identity";
import type { PerformanceSummary } from "@/types/performance";
import { NoRecords, score } from "./ui";
export function PerformanceDashboard({ identity }: { identity: Identity }) {
  const router = useRouter();
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [sort, setSort] = useState("score"),
    [direction, setDirection] = useState("desc"),
    [showActivity, setShowActivity] = useState(true);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
    sort,
    direction,
  });
  const query = useQuery({
    queryKey: ["performance", "vendors", params.toString()],
    queryFn: () => api<PerformanceSummary[]>(`performance/vendors?${params}`),
  });
  return (
    <>
      <PageHeader
        title="Vendor performance"
        description="Compare delivery and compliance evidence across contract-linked reviews."
        metadata="Delivery 50% · compliance 50%"
      >
        <Link className="underline" href="/renewals">
          Review renewals
        </Link>
        {identity.permissions.includes("performance.manage") ? (
          <Link className="underline" href="/performance/reviews/new">
            Create performance review
          </Link>
        ) : null}
      </PageHeader>
      <section className={surface}>
        <div className="grid gap-6 md:grid-cols-4">
          <Field id="performance-search" label="Search vendors">
            <input
              id="performance-search"
              className={inputClass}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </Field>
          <Field id="performance-sort" label="Sort by">
            <select
              id="performance-sort"
              className={inputClass}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="score">Performance score</option>
              <option value="vendor">Vendor name</option>
            </select>
          </Field>
          <Field id="performance-direction" label="Order">
            <select
              id="performance-direction"
              className={inputClass}
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value);
                setPage(1);
              }}
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </Field>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={showActivity}
              onChange={(e) => setShowActivity(e.target.checked)}
            />
            Show commitments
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
              items={query.data.data.map((v) => ({ ...v, id: v.vendorId }))}
              onSelect={(v) =>
                router.push(`/performance/vendors/${v.vendorId}`)
              }
              columns={[
                {
                  key: "vendor",
                  title: "Vendor",
                  render: (v) => (
                    <Link
                      className="underline"
                      href={`/performance/vendors/${v.vendorId}`}
                    >
                      {v.vendorCode} · {v.vendorName}
                    </Link>
                  ),
                },
                {
                  key: "delivery",
                  title: "Delivery",
                  render: (v) => score(v.deliveryScore),
                },
                {
                  key: "compliance",
                  title: "Compliance",
                  render: (v) => score(v.complianceScore),
                },
                {
                  key: "overall",
                  title: "Overall",
                  render: (v) => score(v.overallScore),
                },
                {
                  key: "trend",
                  title: "Trend",
                  render: (v) => (v.trend ? label(v.trend) : "Unavailable"),
                },
                {
                  key: "reviews",
                  title: "Reviews",
                  render: (v) => v.reviewCount,
                },
                ...(showActivity
                  ? [
                      {
                        key: "active",
                        title: "Commitments",
                        render: (v: PerformanceSummary) =>
                          `${v.activeContracts} contracts · ${v.activePos} POs`,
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
            Contract-linked vendors and their measured performance will appear
            here. Create a review once delivery and compliance evidence are
            available.
          </NoRecords>
        )}
      </section>
    </>
  );
}
