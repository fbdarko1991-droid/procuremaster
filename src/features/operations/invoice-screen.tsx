"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ErrorNotice, PageHeader, Skeleton } from "@/features/identity/ui";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import { ActionForm, Fact, Facts, Status, surface, Tabs, Timeline } from "./ui";
import { descriptionField, notesField } from "./operation-create";
import type { Identity } from "@/types/identity";
import type { VendorIdentity } from "@/types/vendor";
import type { InvoiceDetail } from "@/types/operations";
export function InvoiceScreen({
  id,
  identity,
  vendorIdentity,
}: {
  id: string;
  identity?: Identity;
  vendorIdentity?: VendorIdentity;
}) {
  const vendor = !!vendorIdentity,
    prefix = vendor ? "vendor/" : "";
  const query = useQuery({
    queryKey: ["operations", prefix, "invoice", id],
    queryFn: () => api<InvoiceDetail>(`${prefix}invoices/${id}`),
  });
  const [tab, setTab] = useCommunicationTab(),
    [status, setStatus] = useState(""),
    [editing, setEditing] = useState(false);
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const i = query.data.data,
    manage = !vendor && !!identity?.permissions.includes("invoices.manage"),
    upload = manage || vendor;
  return (
    <>
      <PageHeader
        title={`${i.code} · ${i.invoiceNumber}`}
        description={`${i.vendorName} · ${i.poCode}`}
        metadata={`${i.currencyCode} ${i.value} · Received ${new Date(i.receivedAt).toLocaleString()}`}
      >
        <Status value={i.status} />
      </PageHeader>
      <Link className="mb-6 inline-block underline" href={`/${prefix}invoices`}>
        Back to invoices
      </Link>
      <Tabs
        tabs={["Overview", "Documents", "Timeline", "Messages"]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Overview" ? (
        <>
          <section className={surface}>
            <Facts>
              <Fact name="Purchase order">
                <Link
                  className="underline"
                  href={`/${prefix}purchase-orders/${i.purchaseOrderId}`}
                >
                  {i.poCode}
                </Link>
              </Fact>
              <Fact name="Contract">
                {vendor ? (
                  i.contractCode
                ) : (
                  <Link
                    className="underline"
                    href={`/contracts/${i.contractId}`}
                  >
                    {i.contractCode}
                  </Link>
                )}
              </Fact>
              <Fact name="Invoice date">{i.invoiceDate}</Fact>
              <Fact name="Due date">{i.dueDate}</Fact>
              <Fact name="Description">{i.description}</Fact>
              {manage ? <Fact name="Internal notes">{i.notes}</Fact> : null}
            </Facts>
            <p className="text-sm text-muted-foreground">
              Status labels record tracking information. Recording an approved
              or paid status does not approve an invoice or execute a payment.
            </p>
          </section>
          {manage ? (
            <section className={`${surface} mt-6`}>
              <h2 className="text-xl font-semibold">Invoice tracking</h2>
              <button
                type="button"
                className="underline"
                onClick={() => setEditing(!editing)}
              >
                Edit invoice details
              </button>
              {editing ? (
                <ActionForm
                  key={`edit:${i.revision}`}
                  title="Save invoice details"
                  path={`invoices/${id}`}
                  method="PUT"
                  base={{ expectedRevision: i.revision }}
                  fields={[
                    { ...descriptionField, value: i.description },
                    { ...notesField, value: i.notes },
                    {
                      name: "dueDate",
                      label: "Due date",
                      type: "date",
                      value: i.dueDate ?? "",
                    },
                  ]}
                  onSuccess={() => setEditing(false)}
                />
              ) : null}
              <label
                className="block font-medium"
                htmlFor="invoice-tracking-status"
              >
                Record tracking status
              </label>
              <select
                id="invoice-tracking-status"
                className="h-12 w-full max-w-md rounded-lg border bg-white px-4"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Choose tracking status</option>
                {["RECEIVED", "UNDER_REVIEW", "APPROVED", "REJECTED", "PAID"]
                  .filter((s) => s !== i.status)
                  .map((s) => (
                    <option key={s} value={s}>
                      {s.replaceAll("_", " ")}
                    </option>
                  ))}
              </select>
              {status ? (
                <ActionForm
                  key={`${status}:${i.revision}`}
                  title="Record tracking status"
                  path={`invoices/${id}/status`}
                  base={{ expectedRevision: i.revision, status }}
                  fields={[
                    {
                      name: "reason",
                      label:
                        status === "REJECTED"
                          ? "Rejection reason"
                          : "Tracking note",
                      required: status === "REJECTED",
                      type: "textarea",
                    },
                  ]}
                  onSuccess={() => setStatus("")}
                >
                  <p>
                    Record status as {status.replaceAll("_", " ").toLowerCase()}{" "}
                    in the permanent invoice history.
                  </p>
                </ActionForm>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
      {tab === "Documents" ? (
        <DocumentsScreen
          identity={identity}
          entityType="INVOICE"
          entityId={id}
          apiPrefix={`${prefix}invoices/${id}/documents`}
          readOnly={!upload}
          capabilities={{ upload, version: upload, download: true }}
          documentType="INVOICE_DOCUMENT"
          title="Invoice documents"
          description="Upload the actual invoice and retain its file versions on this invoice record."
        />
      ) : null}
      {tab === "Timeline" ? <Timeline items={i.history} /> : null}
      {tab === "Messages" ? (
        <RecordCommunication
          entityType="INVOICE"
          entityId={id}
          vendor={vendor}
        />
      ) : null}
    </>
  );
}
