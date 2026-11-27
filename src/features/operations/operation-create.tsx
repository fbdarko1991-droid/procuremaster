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
import { ActionForm, surface, type FormField } from "./ui";
import type { Identity } from "@/types/identity";
import type { VendorIdentity } from "@/types/vendor";
import type {
  EligibleProcurement,
  Contract,
  PurchaseOrder,
} from "@/types/operations";

export function createdId(data: unknown): string | null {
  return typeof data === "object" &&
    data !== null &&
    "id" in data &&
    typeof data.id === "string"
    ? data.id
    : null;
}
export const titleField: FormField = {
  name: "title",
  label: "Title",
  required: true,
};
export const valueField: FormField = {
  name: "value",
  label: "Value",
  type: "decimal",
  required: true,
};
export const descriptionField: FormField = {
  name: "description",
  label: "Description",
  type: "textarea",
};
export const notesField: FormField = {
  name: "notes",
  label: "Internal notes",
  type: "textarea",
};

export function ContractCreate({
  procurementId,
  identity,
}: {
  procurementId?: string;
  identity: Identity;
}) {
  const router = useRouter(),
    [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["operations", "eligible-contracts", search],
    queryFn: () =>
      api<EligibleProcurement[]>(
        `contracts/eligible?${new URLSearchParams({ pageSize: "100", search })}`,
      ),
  });
  const selected = query.data?.data.find(
    (p) => p.procurementId === procurementId,
  );
  if (!identity.permissions.includes("contracts.manage"))
    return (
      <ErrorNotice message="You do not have permission to create contracts." />
    );
  return (
    <>
      <PageHeader
        title="Create contract"
        description="Create one agreement for a procurement with a durable approved vendor selection."
        metadata="The selected vendor and procurement are verified when the contract is created."
      />
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : procurementId ? (
        selected ? (
          <section className={surface}>
            <h2 className="text-lg font-semibold">
              {selected.procurementCode} · {selected.vendorName}
            </h2>
            <ActionForm
              key={selected.procurementId}
              title="Create contract"
              path="contracts"
              base={{ procurementId: selected.procurementId }}
              idempotent
              fields={[
                { ...titleField, value: selected.title },
                descriptionField,
                notesField,
                { ...valueField, value: selected.value },
                {
                  name: "currencyCode",
                  label: "Currency code",
                  required: true,
                  value: selected.currencyCode,
                },
                {
                  name: "startDate",
                  label: "Start date",
                  type: "date",
                  required: true,
                },
                {
                  name: "endDate",
                  label: "End date",
                  type: "date",
                  required: true,
                },
              ]}
              onSuccess={(d) => {
                const id = createdId(d);
                if (id) router.push(`/contracts/${id}`);
              }}
            />
          </section>
        ) : (
          <Empty
            title="Procurement is not eligible"
            description="The procurement must have a final approved selection and no existing contract."
          >
            <Link className="underline" href="/contracts/new">
              Choose another procurement
            </Link>
          </Empty>
        )
      ) : (
        <>
          <Field id="eligible-search" label="Find approved selection">
            <input
              id="eligible-search"
              className={`${inputClass} mb-6 max-w-md`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          {query.data.data.length ? (
            <section className={surface}>
              <ul className="space-y-6">
                {query.data.data.map((p) => (
                  <li key={p.procurementId}>
                    <Link
                      className="font-medium underline"
                      href={`/contracts/new?procurementId=${p.procurementId}`}
                    >
                      {p.procurementCode} · {p.title}
                    </Link>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {p.vendorName} · {p.currencyCode} {p.value}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <Empty
              title="No eligible selections"
              description="Complete business and finance approval, then explicitly select the vendor before creating a contract."
            >
              <Link className="underline" href="/approvals">
                Open approvals
              </Link>
            </Empty>
          )}
        </>
      )}
    </>
  );
}
export function PoCreate({
  contractId,
  identity,
}: {
  contractId?: string;
  identity: Identity;
}) {
  const router = useRouter(),
    [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["operations", "po-contracts", search],
    queryFn: () =>
      api<Contract[]>(
        `contracts?${new URLSearchParams({ pageSize: "100", search, status: "ACTIVE", sort: "created", direction: "desc" })}`,
      ),
  });
  const contract = useQuery({
    queryKey: ["operations", "contract", contractId],
    queryFn: () => api<Contract>(`contracts/${contractId}`),
    enabled: !!contractId,
  });
  if (!identity.permissions.includes("purchase_orders.manage"))
    return (
      <ErrorNotice message="You do not have permission to create purchase orders." />
    );
  return (
    <>
      <PageHeader
        title="Create purchase order"
        description="Prepare a draft against a currently active contract."
        metadata="Drafts remain private until explicitly issued."
      />
      {contractId ? (
        contract.isPending ? (
          <Skeleton />
        ) : contract.isError ? (
          <ErrorNotice message={contract.error.message} />
        ) : contract.data.data.status !== "ACTIVE" ? (
          <ErrorNotice message="Purchase orders require a currently active contract." />
        ) : (
          <section className={surface}>
            <h2 className="text-lg font-semibold">
              {contract.data.data.code} · {contract.data.data.vendorName}
            </h2>
            <p>Currency: {contract.data.data.currencyCode}</p>
            <ActionForm
              title="Create purchase order draft"
              path="purchase-orders"
              idempotent
              base={{
                contractId,
                currencyCode: contract.data.data.currencyCode,
              }}
              fields={[
                titleField,
                descriptionField,
                notesField,
                valueField,
                {
                  name: "expectedDeliveryDate",
                  label: "Expected delivery date",
                  type: "date",
                },
              ]}
              onSuccess={(d) => {
                const id = createdId(d);
                if (id) router.push(`/purchase-orders/${id}`);
              }}
            />
          </section>
        )
      ) : (
        <>
          <Field id="po-contract-search" label="Search active contracts">
            <input
              id="po-contract-search"
              className={`${inputClass} mb-6 max-w-md`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          {query.isPending ? (
            <Skeleton />
          ) : query.isError ? (
            <ErrorNotice message={query.error.message} />
          ) : query.data.data.length ? (
            <section className={surface}>
              <ul className="space-y-6">
                {query.data.data.map((c) => (
                  <li key={c.id}>
                    <Link
                      className="font-medium underline"
                      href={`/purchase-orders/new?contractId=${c.id}`}
                    >
                      {c.code} · {c.title}
                    </Link>
                    <p className="mt-2 text-sm">
                      {c.vendorName} · {c.currencyCode} {c.value}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <Empty
              title="No active contracts"
              description="Record a signed agreement and activate a contract before drafting purchase orders."
            >
              <Link className="underline" href="/contracts">
                View contracts
              </Link>
            </Empty>
          )}
        </>
      )}
    </>
  );
}
export function InvoiceCreate({
  purchaseOrderId,
  identity,
  vendorIdentity,
}: {
  purchaseOrderId?: string;
  identity?: Identity;
  vendorIdentity?: VendorIdentity;
}) {
  const router = useRouter(),
    vendor = !!vendorIdentity,
    prefix = vendor ? "vendor/" : "",
    [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["operations", prefix, "invoice-pos", search],
    queryFn: () =>
      api<PurchaseOrder[]>(
        `${prefix}purchase-orders?${new URLSearchParams({ pageSize: "100", search, sort: "issueDate", direction: "desc" })}`,
      ),
    enabled: !purchaseOrderId,
  });
  const po = useQuery({
    queryKey: ["operations", prefix, "purchase-order", purchaseOrderId],
    queryFn: () =>
      api<PurchaseOrder>(`${prefix}purchase-orders/${purchaseOrderId}`),
    enabled: !!purchaseOrderId,
  });
  if (!vendor && !identity?.permissions.includes("invoices.manage"))
    return (
      <ErrorNotice message="You do not have permission to record invoices." />
    );
  return (
    <>
      <PageHeader
        title="Record invoice"
        description="Record invoice details, then upload the original file on the invoice record."
        metadata="Invoice status is tracking only. Currency comes from the issued purchase order."
      />
      {purchaseOrderId ? (
        po.isPending ? (
          <Skeleton />
        ) : po.isError ? (
          <ErrorNotice message={po.error.message} />
        ) : !po.data.data.publishedVersion ? (
          <ErrorNotice message="Invoices require an issued purchase order." />
        ) : (
          <section className={surface}>
            <h2 className="text-lg font-semibold">
              {po.data.data.code} · {po.data.data.vendorName}
            </h2>
            <p>Invoice currency: {po.data.data.currencyCode}</p>
            <ActionForm
              title="Record invoice"
              path={`${prefix}invoices`}
              idempotent
              base={{ purchaseOrderId }}
              fields={[
                {
                  name: "invoiceNumber",
                  label: "Vendor invoice number",
                  required: true,
                },
                valueField,
                {
                  name: "invoiceDate",
                  label: "Invoice date",
                  type: "date",
                  required: true,
                },
                { name: "dueDate", label: "Due date", type: "date" },
                descriptionField,
                ...(!vendor ? [notesField] : []),
              ]}
              onSuccess={(d) => {
                const id = createdId(d);
                if (id) router.push(`/${prefix}invoices/${id}`);
              }}
            />
          </section>
        )
      ) : (
        <>
          <Field id="invoice-po-search" label="Search issued purchase orders">
            <input
              id="invoice-po-search"
              className={`${inputClass} mb-6 max-w-md`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          {query.isPending ? (
            <Skeleton />
          ) : query.isError ? (
            <ErrorNotice message={query.error.message} />
          ) : query.data.data.some((p) => p.publishedVersion > 0) ? (
            <section className={surface}>
              <ul className="space-y-6">
                {query.data.data
                  .filter((p) => p.publishedVersion > 0)
                  .map((p) => (
                    <li key={p.id}>
                      <Link
                        className="font-medium underline"
                        href={`/${prefix}invoices/new?purchaseOrderId=${p.id}`}
                      >
                        {p.code} · {p.title}
                      </Link>
                      <p className="mt-2 text-sm">
                        {p.vendorName} · {p.currencyCode} {p.value}
                      </p>
                    </li>
                  ))}
              </ul>
            </section>
          ) : (
            <Empty
              title="No issued purchase orders"
              description="An issued purchase order is required before an invoice can be recorded."
            >
              <Link className="underline" href={`/${prefix}purchase-orders`}>
                View purchase orders
              </Link>
            </Empty>
          )}
        </>
      )}
    </>
  );
}
