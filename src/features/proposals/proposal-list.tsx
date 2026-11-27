"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  api,
  Empty,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import type { Identity } from "@/types/identity";
import type { VendorIdentity } from "@/types/vendor";
import type { ProposalSummary } from "@/types/proposals";
const statuses = [
  "DRAFT",
  "SUBMITTED",
  "UPDATED",
  "UNDER_REVIEW",
  "CLARIFICATION_REQUIRED",
  "WITHDRAWN",
  "SHORTLISTED",
  "SELECTED",
  "NOT_SHORTLISTED",
];
export function VendorProposalList({
  identity,
  status,
  submittedOnly,
}: {
  identity: VendorIdentity;
  status?: string;
  submittedOnly?: boolean;
}) {
  return (
    <ProposalList
      vendor
      companyName={identity.company.legalName}
      initialStatus={status}
      submittedOnly={submittedOnly}
    />
  );
}
export function ProposalRepository({ identity }: { identity: Identity }) {
  return identity.permissions.includes("proposals.read") ? (
    <ProposalList />
  ) : (
    <ErrorNotice message="You do not have permission to read proposals." />
  );
}
function ProposalList({
  vendor = false,
  companyName,
  initialStatus = "",
  submittedOnly = false,
}: {
  vendor?: boolean;
  companyName?: string;
  initialStatus?: string;
  submittedOnly?: boolean;
}) {
  const router = useRouter();
  const [page, setPage] = useState(1),
    [filters, setFilters] = useState({
      search: "",
      status: initialStatus,
      vendorId: "",
      rfpId: "",
      from: "",
      to: "",
      sort: "submitted",
      direction: "desc",
    });
  const [visible, setVisible] = useState({
    vendor: true,
    rfp: true,
    status: true,
    value: true,
    submitted: true,
  });
  const queryString = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search: filters.search,
    ...(vendor && submittedOnly ? { submittedOnly: "true" } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(!vendor
      ? Object.fromEntries(
          Object.entries(filters).filter(
            ([k, v]) => !["search", "status"].includes(k) && v,
          ),
        )
      : {}),
  });
  const query = useQuery({
    queryKey: ["proposals", vendor, queryString.toString()],
    queryFn: () =>
      api<ProposalSummary[]>(
        `${vendor ? "vendor/" : ""}proposals?${queryString}`,
      ),
  });
  function filter(key: keyof typeof filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }
  const columns = [
    {
      key: "title",
      title: "Proposal",
      render: (p: ProposalSummary) => (
        <Link
          className="font-medium underline"
          href={`${vendor ? "/vendor" : ""}/proposals/${p.id}`}
        >
          {p.code ?? "Private draft"} · {p.title || "Untitled proposal"}
        </Link>
      ),
    },
    ...(visible.vendor && !vendor
      ? [
          {
            key: "vendor",
            title: "Vendor",
            render: (p: ProposalSummary) => p.vendorName,
          },
        ]
      : []),
    ...(visible.rfp
      ? [
          {
            key: "rfp",
            title: "RFP",
            render: (p: ProposalSummary) => `${p.rfpCode} · ${p.rfpTitle}`,
          },
        ]
      : []),
    ...(visible.status
      ? [
          {
            key: "status",
            title: "Status",
            render: (p: ProposalSummary) => (
              <span className="rounded-full bg-muted px-3 py-1 text-xs">
                {p.status.replaceAll("_", " ")}
              </span>
            ),
          },
        ]
      : []),
    ...(visible.value
      ? [
          {
            key: "value",
            title: "Value",
            render: (p: ProposalSummary) =>
              p.proposedValue
                ? `${p.currencyCode} ${p.proposedValue}`
                : "Not provided",
          },
        ]
      : []),
    ...(visible.submitted
      ? [
          {
            key: "submitted",
            title: "Submitted",
            render: (p: ProposalSummary) =>
              p.submittedAt
                ? new Date(p.submittedAt).toLocaleString()
                : "Not submitted",
          },
        ]
      : []),
  ];
  return (
    <>
      <PageHeader
        title={vendor ? "Your proposals" : "Proposal repository"}
        description={
          vendor
            ? `${companyName} · Private drafts and submitted proposal packages.`
            : "Review submitted packages and contextual clarification exchanges."
        }
        metadata={`${query.data?.meta?.totalRecords ?? 0} proposals`}
      >
        {vendor ? (
          <Link className="underline" href="/vendor/rfps">
            View RFP invitations
          </Link>
        ) : null}
      </PageHeader>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <Field id="proposal-search" label="Search proposals">
          <input
            id="proposal-search"
            value={filters.search}
            onChange={(e) => filter("search", e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field id="proposal-status" label="Status">
          <select
            id="proposal-status"
            value={filters.status}
            onChange={(e) => filter("status", e.target.value)}
            className={inputClass}
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {s.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </Field>
        {!vendor ? (
          <>
            <ProposalFilterLookup
              kind="vendor"
              value={filters.vendorId}
              onChange={(value) => filter("vendorId", value)}
            />
            <ProposalFilterLookup
              kind="rfp"
              value={filters.rfpId}
              onChange={(value) => filter("rfpId", value)}
            />
            <Field id="proposal-from" label="Submitted from">
              <input
                id="proposal-from"
                type="date"
                className={inputClass}
                value={filters.from}
                onChange={(e) => filter("from", e.target.value)}
              />
            </Field>
            <Field id="proposal-to" label="Submitted to">
              <input
                id="proposal-to"
                type="date"
                className={inputClass}
                value={filters.to}
                onChange={(e) => filter("to", e.target.value)}
              />
            </Field>
            <Field id="proposal-sort" label="Sort by">
              <select
                id="proposal-sort"
                className={inputClass}
                value={filters.sort}
                onChange={(e) => filter("sort", e.target.value)}
              >
                <option value="submitted">Submission date</option>
                <option value="vendor">Vendor</option>
                <option value="status">Status</option>
              </select>
            </Field>
            <Field id="proposal-direction" label="Sort direction">
              <select
                id="proposal-direction"
                className={inputClass}
                value={filters.direction}
                onChange={(e) => filter("direction", e.target.value)}
              >
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>
            </Field>
          </>
        ) : null}
      </div>
      <details className="mb-4">
        <summary className="cursor-pointer">Visible columns</summary>
        <div className="mt-4 flex flex-wrap gap-4">
          {Object.entries(visible)
            .filter(([key]) => !vendor || key !== "vendor")
            .map(([key, value]) => (
              <label key={key} className="flex gap-2">
                <input
                  type="checkbox"
                  checked={value}
                  onChange={(e) =>
                    setVisible((current) => ({
                      ...current,
                      [key]: e.target.checked,
                    }))
                  }
                />
                {key}
              </label>
            ))}
        </div>
      </details>
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : query.data.data.length ? (
        <section className="rounded-xl border bg-white">
          <RecordsTable
            items={query.data.data}
            columns={columns}
            onSelect={(p) =>
              router.push(`${vendor ? "/vendor" : ""}/proposals/${p.id}`)
            }
          />
        </section>
      ) : (
        <Empty
          title="No proposals found"
          description={
            vendor
              ? "Start a proposal from an RFP invitation, or adjust your filters."
              : "Submitted proposals appear here. Adjust your filters to find a package."
          }
        >
          {vendor ? (
            <Link className="underline" href="/vendor/rfps">
              View RFP invitations
            </Link>
          ) : (
            <Button
              className={secondaryClass}
              onClick={() => {
                setFilters({
                  search: "",
                  status: "",
                  vendorId: "",
                  rfpId: "",
                  from: "",
                  to: "",
                  sort: "submitted",
                  direction: "desc",
                });
                setPage(1);
              }}
            >
              Clear filters
            </Button>
          )}
        </Empty>
      )}
      <div className="mt-6 flex items-center gap-4">
        <Button
          className={secondaryClass}
          disabled={page === 1 || query.isFetching}
          onClick={() => setPage(page - 1)}
        >
          Previous page
        </Button>
        <span>
          Page {page} of {Math.max(1, query.data?.meta?.totalPages ?? 1)}
        </span>
        <Button
          className={secondaryClass}
          disabled={
            query.isFetching || page >= (query.data?.meta?.totalPages ?? 1)
          }
          onClick={() => setPage(page + 1)}
        >
          Next page
        </Button>
      </div>
    </>
  );
}
function ProposalFilterLookup({
  kind,
  value,
  onChange,
}: {
  kind: "vendor" | "rfp";
  value: string;
  onChange: (value: string) => void;
}) {
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["proposal-filter-options", kind, search],
    queryFn: () =>
      api<
        {
          id: string;
          code: string;
          legalName?: string;
          displayName?: string;
          title?: string;
        }[]
      >(
        `${kind === "vendor" ? "vendors" : "rfps"}?${new URLSearchParams({ search, pageSize: "100" })}`,
      ),
  });
  return (
    <div className="space-y-2">
      <Field
        id={`proposal-${kind}-search`}
        label={kind === "vendor" ? "Find vendor" : "Find RFP"}
      >
        <input
          id={`proposal-${kind}-search`}
          className={inputClass}
          value={search}
          placeholder={
            kind === "vendor"
              ? "Search vendor names"
              : "Search RFP names or codes"
          }
          onChange={(e) => setSearch(e.target.value)}
        />
      </Field>
      <label className="sr-only" htmlFor={`proposal-${kind}`}>
        {kind === "vendor" ? "Vendor filter" : "RFP filter"}
      </label>
      <select
        id={`proposal-${kind}`}
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">
          {kind === "vendor" ? "All vendors" : "All RFPs"}
        </option>
        {value && !query.data?.data.some((item) => item.id === value) ? (
          <option value={value}>
            Selected {kind === "vendor" ? "vendor" : "RFP"}
          </option>
        ) : null}
        {query.data?.data.map((item) => (
          <option key={item.id} value={item.id}>
            {item.code} · {item.displayName || item.legalName || item.title}
          </option>
        ))}
      </select>
      {query.isPending ? (
        <p role="status" className="text-xs text-muted-foreground">
          Loading options…
        </p>
      ) : query.isError ? (
        <p role="alert" className="text-xs text-destructive">
          {query.error.message}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Search to narrow available options.
        </p>
      )}
    </div>
  );
}
