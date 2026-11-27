"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  api,
  Empty,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Skeleton,
} from "@/features/identity/ui";
import { RecordsTable } from "@/features/procurement/records-table";
import { Pagination, Status, label, surface } from "./ui";
import type { Identity } from "@/types/identity";
import type { VendorIdentity } from "@/types/vendor";
import type {
  Contract,
  PurchaseOrder,
  Invoice,
  OperationsDashboard,
} from "@/types/operations";

type ListRecord = Contract | PurchaseOrder | Invoice;
const definitions = {
  contracts: {
    title: "Contracts",
    description:
      "Manage selected-vendor agreements, signed files, amendments and renewal dates.",
    permission: "contracts.manage",
    statuses: [
      "DRAFT",
      "PENDING_SIGNATURE",
      "ACTIVE",
      "EXPIRING_SOON",
      "EXPIRED",
      "TERMINATED",
    ],
    sorts: ["created", "value", "endDate"],
  },
  "purchase-orders": {
    title: "Purchase orders",
    description:
      "Track issued commitments, delivery and acknowledgment of each published version.",
    permission: "purchase_orders.manage",
    statuses: [
      "DRAFT",
      "ISSUED",
      "ACKNOWLEDGED",
      "IN_PROGRESS",
      "COMPLETED",
      "CANCELLED",
    ],
    sorts: ["issueDate", "value", "deliveryDate"],
  },
  invoices: {
    title: "Invoices",
    description:
      "Track invoice documents and recorded status against actual purchase orders.",
    permission: "invoices.manage",
    statuses: ["RECEIVED", "UNDER_REVIEW", "APPROVED", "REJECTED", "PAID"],
    sorts: ["date", "value", "status"],
  },
};
function Repository({
  kind,
  identity,
  vendorIdentity,
}: {
  kind: keyof typeof definitions;
  identity?: Identity;
  vendorIdentity?: VendorIdentity;
}) {
  const config = definitions[kind],
    router = useRouter();
  const vendor = !!vendorIdentity,
    prefix = vendor ? `vendor/${kind}` : kind,
    href = vendor ? `/vendor/${kind}` : `/${kind}`;
  const [page, setPage] = useState(1),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [sort, setSort] = useState(config.sorts[0] ?? "created"),
    [direction, setDirection] = useState("desc"),
    [view, setView] = useState("table"),
    [dates, setDates] = useState({ from: "", to: "" }),
    [showVendor, setShowVendor] = useState(true);
  const params = new URLSearchParams({
    page: String(page),
    pageSize: "25",
    search,
    sort,
    direction,
    ...(status ? { status } : {}),
    ...(kind === "contracts" && dates.to ? { expiresBefore: dates.to } : {}),
    ...(kind === "purchase-orders"
      ? {
          ...(dates.from ? { from: dates.from } : {}),
          ...(dates.to ? { to: dates.to } : {}),
        }
      : {}),
  });
  const query = useQuery({
    queryKey: ["operations", prefix, params.toString()],
    queryFn: () => api<ListRecord[]>(`${prefix}?${params}`),
  });
  const canCreate = vendor
    ? kind === "invoices"
    : identity?.permissions.includes(config.permission);
  const columns = [
    {
      key: "record",
      title: "Record",
      render: (r: ListRecord) => (
        <>
          <Link className="font-medium underline" href={`${href}/${r.id}`}>
            {r.code}
          </Link>
          <p className="mt-2 text-xs text-muted-foreground">
            {"title" in r ? r.title : r.invoiceNumber}
          </p>
        </>
      ),
    },
    ...(showVendor
      ? [
          {
            key: "vendor",
            title: "Vendor",
            render: (r: ListRecord) => r.vendorName,
          },
        ]
      : []),
    {
      key: "value",
      title: "Value",
      render: (r: ListRecord) => `${r.currencyCode} ${r.value}`,
    },
    {
      key: "status",
      title: "Status",
      render: (r: ListRecord) => <Status value={r.status} />,
    },
    {
      key: "date",
      title:
        kind === "contracts"
          ? "End date"
          : kind === "purchase-orders"
            ? "Delivery date"
            : "Invoice date",
      render: (r: ListRecord) =>
        "endDate" in r
          ? r.endDate
          : "expectedDeliveryDate" in r
            ? (r.expectedDeliveryDate ?? "—")
            : r.invoiceDate,
    },
  ];
  return (
    <>
      <PageHeader
        title={config.title}
        description={
          vendor
            ? `Your company's ${config.title.toLowerCase()}. ${kind === "purchase-orders" ? "Only issued versions are visible." : "Record tracking does not execute payments."}`
            : config.description
        }
        metadata={`${query.data?.meta?.totalRecords ?? 0} records`}
      >
        {canCreate ? (
          <Link
            className="rounded-lg bg-primary px-4 py-3 font-semibold"
            href={`${href}/new`}
          >
            {kind === "contracts"
              ? "Create contract"
              : kind === "purchase-orders"
                ? "Create purchase order"
                : "Record invoice"}
          </Link>
        ) : null}
      </PageHeader>
      <div className="mb-6 grid gap-4 md:grid-cols-4">
        <Field
          id={`${kind}-search`}
          label={`Search ${config.title.toLowerCase()}`}
        >
          <input
            id={`${kind}-search`}
            className={inputClass}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </Field>
        <Field id={`${kind}-status`} label="Status">
          <select
            id={`${kind}-status`}
            className={inputClass}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {config.statuses
              .filter((s) => !vendor || s !== "DRAFT")
              .map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
          </select>
        </Field>
        <Field id={`${kind}-sort`} label="Sort by">
          <select
            id={`${kind}-sort`}
            className={inputClass}
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            {config.sorts.map((s) => (
              <option key={s} value={s}>
                {s.replace(/([A-Z])/g, " $1")}
              </option>
            ))}
          </select>
        </Field>
        <Field id={`${kind}-direction`} label="Sort direction">
          <select
            id={`${kind}-direction`}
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
        {kind === "purchase-orders" ? (
          <Field id="orders-from" label="Issued from">
            <input
              id="orders-from"
              type="date"
              className={inputClass}
              value={dates.from}
              onChange={(e) => {
                setDates({ ...dates, from: e.target.value });
                setPage(1);
              }}
            />
          </Field>
        ) : null}
        {kind !== "invoices" ? (
          <Field
            id="operations-to"
            label={kind === "contracts" ? "Expires before" : "Issued through"}
          >
            <input
              id="operations-to"
              type="date"
              className={inputClass}
              value={dates.to}
              onChange={(e) => {
                setDates({ ...dates, to: e.target.value });
                setPage(1);
              }}
            />
          </Field>
        ) : null}
        <Field id={`${kind}-view`} label="View">
          <select
            id={`${kind}-view`}
            className={inputClass}
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            <option value="table">Table</option>
            <option value="cards">Cards</option>
          </select>
        </Field>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={showVendor}
            onChange={(e) => setShowVendor(e.target.checked)}
          />
          Show vendor column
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
        view === "table" ? (
          <section className="rounded-xl border bg-white">
            <RecordsTable
              items={query.data.data}
              columns={columns}
              onSelect={(r) => router.push(`${href}/${r.id}`)}
            />
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {query.data.data.map((r) => (
              <Link key={r.id} href={`${href}/${r.id}`} className={surface}>
                <h2 className="text-lg font-semibold">
                  {r.code} · {"title" in r ? r.title : r.invoiceNumber}
                </h2>
                <p>
                  {r.vendorName} · {r.currencyCode} {r.value}
                </p>
                <Status value={r.status} />
              </Link>
            ))}
          </div>
        )
      ) : (
        <Empty
          title={`No matching ${config.title.toLowerCase()}`}
          description="Change your filters or complete the preceding procurement workflow."
        >
          <Link
            className="underline"
            href={vendor ? "/vendor/dashboard" : "/operations"}
          >
            Return to dashboard
          </Link>
        </Empty>
      )}
      <Pagination
        page={page}
        pages={Math.max(1, query.data?.meta?.totalPages ?? 1)}
        onChange={setPage}
      />
    </>
  );
}
export function ContractList({ identity }: { identity: Identity }) {
  return <Repository kind="contracts" identity={identity} />;
}
export function PoList({
  identity,
  vendorIdentity,
}: {
  identity?: Identity;
  vendorIdentity?: VendorIdentity;
}) {
  return (
    <Repository
      kind="purchase-orders"
      identity={identity}
      vendorIdentity={vendorIdentity}
    />
  );
}
export function InvoiceList({
  identity,
  vendorIdentity,
}: {
  identity?: Identity;
  vendorIdentity?: VendorIdentity;
}) {
  return (
    <Repository
      kind="invoices"
      identity={identity}
      vendorIdentity={vendorIdentity}
    />
  );
}
export function OperationsDashboardScreen({
  identity,
}: {
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["operations", "dashboard"],
    queryFn: () => api<OperationsDashboard>("operations/dashboard"),
    refetchInterval: 60000,
  });
  if (!identity.permissions.includes("operations.read"))
    return (
      <ErrorNotice message="You do not have permission to view operations." />
    );
  return (
    <>
      <PageHeader
        title="Operations"
        description="Monitor agreements, delivery commitments and invoice tracking."
        metadata="Amounts remain separate for each currency."
      />
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <>
          <div className="mb-8 grid gap-6 md:grid-cols-4">
            {[
              {
                name: "Active contracts",
                value: query.data.data.contracts.active,
                detail: `${query.data.data.contracts.expiring} expiring · ${query.data.data.contracts.expired} expired`,
                href: "/contracts",
              },
              {
                name: "Active purchase orders",
                value: query.data.data.purchaseOrders.active,
                detail: `${query.data.data.purchaseOrders.completed} completed`,
                href: "/purchase-orders",
              },
              {
                name: "Overdue deliveries",
                value: query.data.data.purchaseOrders.overdue,
                detail: "Review expected delivery dates",
                href: "/purchase-orders",
              },
              {
                name: "Open invoices",
                value: query.data.data.invoices.open,
                detail: `${query.data.data.invoices.paid} recorded paid · ${query.data.data.invoices.total} total`,
                href: "/invoices",
              },
            ].map((c) => (
              <Link key={c.name} href={c.href} className={surface}>
                <h2 className="text-lg font-semibold">{c.name}</h2>
                <p className="text-3xl font-bold">{c.value}</p>
                <p className="text-xs text-muted-foreground">{c.detail}</p>
                <span className="block underline">View records</span>
              </Link>
            ))}
          </div>
          <section className={surface}>
            <h2 className="text-xl font-semibold">
              Financial visibility by currency
            </h2>
            <p>
              Contract commitments, purchase orders and invoice totals are
              separate measures.
            </p>
            {query.data.data.totals.length ? (
              <RecordsTable
                items={query.data.data.totals.map((t) => ({
                  ...t,
                  id: t.currencyCode,
                }))}
                columns={[
                  {
                    key: "currency",
                    title: "Currency",
                    render: (r) => r.currencyCode,
                  },
                  {
                    key: "contract",
                    title: "Contract commitments",
                    render: (r) => r.contractValue,
                  },
                  { key: "po", title: "PO value", render: (r) => r.poValue },
                  {
                    key: "invoice",
                    title: "Invoice value",
                    render: (r) => r.invoiceValue,
                  },
                ]}
              />
            ) : (
              <p>No financial activity recorded.</p>
            )}
          </section>
        </>
      )}
    </>
  );
}
