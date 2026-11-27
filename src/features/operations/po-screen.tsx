"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ErrorNotice, PageHeader, Skeleton } from "@/features/identity/ui";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import {
  ActionForm,
  Fact,
  Facts,
  Status,
  surface,
  Tabs,
  Timeline,
  type FormField,
} from "./ui";
import {
  descriptionField,
  notesField,
  titleField,
  valueField,
} from "./operation-create";
import type { Identity } from "@/types/identity";
import type { VendorIdentity } from "@/types/vendor";
import type { PurchaseOrderDetail } from "@/types/operations";
export function PoScreen({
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
    queryKey: ["operations", prefix, "purchase-order", id],
    queryFn: () => api<PurchaseOrderDetail>(`${prefix}purchase-orders/${id}`),
  });
  const [tab, setTab] = useCommunicationTab(),
    [action, setAction] = useState("");
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const p = query.data.data,
    manage =
      !vendor && !!identity?.permissions.includes("purchase_orders.manage"),
    draft = p.currentVersion > p.publishedVersion,
    terminal = p.status === "CANCELLED" || p.status === "COMPLETED",
    base = { expectedRevision: p.revision };
  const fields: FormField[] = [
    { ...titleField, value: p.title },
    { ...descriptionField, value: p.description },
    { ...notesField, value: p.notes },
    { ...valueField, value: p.value },
    {
      name: "expectedDeliveryDate",
      label: "Expected delivery date",
      type: "date",
      value: p.expectedDeliveryDate ?? "",
    },
  ];
  const issued = p.versions.find((v) => v.version === p.publishedVersion);
  return (
    <>
      <PageHeader
        title={`${p.code} · ${p.title}`}
        description={`${p.vendorName} · ${p.contractCode}`}
        metadata={`${p.currencyCode} ${p.value} · ${vendor ? `Issued version ${p.publishedVersion}` : `Current version ${p.currentVersion} · Published version ${p.publishedVersion}`}`}
      >
        <Status value={p.status} />
      </PageHeader>
      <Link
        className="mb-6 inline-block underline"
        href={`/${prefix}purchase-orders`}
      >
        Back to purchase orders
      </Link>
      {!vendor && draft && p.publishedVersion > 0 ? (
        <p role="status" className="mb-6 rounded-lg border bg-white p-4">
          Amendment version {p.currentVersion} is unpublished. The vendor
          continues to see version {p.publishedVersion} until you explicitly
          issue the amendment.
        </p>
      ) : null}
      <Tabs
        tabs={[
          "Overview",
          "Documents",
          "Versions & acknowledgment",
          "Timeline",
          "Messages",
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Overview" ? (
        <>
          <section className={surface}>
            <Facts>
              <Fact name="Contract">
                {vendor ? (
                  p.contractCode
                ) : (
                  <Link
                    className="underline"
                    href={`/contracts/${p.contractId}`}
                  >
                    {p.contractCode}
                  </Link>
                )}
              </Fact>
              <Fact name="Expected delivery">{p.expectedDeliveryDate}</Fact>
              <Fact name="Issued date">{p.issueDate}</Fact>
              <Fact name="Closed">{p.closedAt ?? "Open"}</Fact>
              <Fact name="Description">{p.description}</Fact>
              {manage ? <Fact name="Internal notes">{p.notes}</Fact> : null}
              <Fact
                name={`Published version ${p.publishedVersion} acknowledgment`}
              >
                {issued?.acknowledgedAt ?? "Awaiting acknowledgment"}
              </Fact>
            </Facts>
          </section>
          {!terminal &&
          p.publishedVersion > 0 &&
          (vendor || identity?.permissions.includes("invoices.manage")) ? (
            <Link
              className="my-6 inline-block underline"
              href={`/${prefix}invoices/new?purchaseOrderId=${id}`}
            >
              Record invoice for this order
            </Link>
          ) : null}
          {vendor &&
          !terminal &&
          p.publishedVersion > 0 &&
          !issued?.acknowledgedAt ? (
            <section
              key={`${p.publishedVersion}:${issued?.acknowledgedAt}`}
              className={`${surface} mt-6`}
            >
              <h2 className="text-xl font-semibold">
                Acknowledge issued version {p.publishedVersion}
              </h2>
              <ActionForm
                title={`Acknowledge version ${p.publishedVersion}`}
                path={`vendor/purchase-orders/${id}/acknowledge`}
                base={{ expectedVersion: p.publishedVersion }}
                idempotent
                fields={[
                  {
                    name: "notes",
                    label: "Acknowledgment notes",
                    type: "textarea",
                  },
                ]}
              >
                <p>
                  Your acknowledgment applies only to this issued version. A
                  newly issued amendment requires a fresh acknowledgment.
                </p>
              </ActionForm>
            </section>
          ) : null}
          {manage ? (
            <section className={`${surface} mt-6`}>
              <h2 className="text-xl font-semibold">Purchase order actions</h2>
              <div className="flex flex-wrap gap-4">
                {draft && !terminal ? (
                  <>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setAction("save")}
                    >
                      Edit unpublished draft
                    </button>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setAction("issue")}
                    >
                      Issue version {p.currentVersion}
                    </button>
                  </>
                ) : null}
                {p.publishedVersion > 0 && !draft && !terminal ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setAction("amend")}
                  >
                    Prepare reasoned amendment
                  </button>
                ) : null}
                {p.status === "ACKNOWLEDGED" ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setAction("start")}
                  >
                    Start delivery
                  </button>
                ) : null}
                {p.status === "IN_PROGRESS" ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setAction("complete")}
                  >
                    Mark completed
                  </button>
                ) : null}
                {!terminal ? (
                  <button
                    type="button"
                    className="text-destructive underline"
                    onClick={() => setAction("cancel")}
                  >
                    Cancel order
                  </button>
                ) : null}
                {p.status === "COMPLETED" && !p.closedAt ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setAction("close")}
                  >
                    Close completed order
                  </button>
                ) : null}
              </div>
              {action ? (
                <div key={`${action}:${p.revision}`} className="border-t pt-6">
                  <ActionForm
                    title={
                      action === "save"
                        ? "Save unpublished draft"
                        : action === "issue"
                          ? `Confirm issue of version ${p.currentVersion}`
                          : action === "amend"
                            ? "Create amendment draft"
                            : action === "close"
                              ? "Confirm closure"
                              : action === "complete"
                                ? "Confirm completion"
                                : action === "start"
                                  ? "Confirm delivery start"
                                  : "Confirm cancellation"
                    }
                    path={
                      action === "save"
                        ? `purchase-orders/${id}`
                        : `purchase-orders/${id}/${["issue", "amend"].includes(action) ? action : "transition"}`
                    }
                    method={action === "save" ? "PUT" : "POST"}
                    base={{
                      ...base,
                      ...(["start", "complete", "cancel", "close"].includes(
                        action,
                      )
                        ? { action }
                        : {}),
                    }}
                    idempotent={["issue", "amend"].includes(action)}
                    fields={
                      action === "save"
                        ? fields
                        : action === "amend"
                          ? [
                              {
                                name: "reason",
                                label: "Amendment reason",
                                required: true,
                                type: "textarea",
                              },
                              ...fields,
                            ]
                          : action === "cancel"
                            ? [
                                {
                                  name: "reason",
                                  label: "Cancellation reason",
                                  required: true,
                                  type: "textarea",
                                },
                              ]
                            : []
                    }
                    onSuccess={() => setAction("")}
                  >
                    <p>
                      {action === "issue"
                        ? "Issue the current draft and its attached files to the vendor. Any previous acknowledgment remains in history; this issued version needs its own acknowledgment."
                        : action === "amend"
                          ? "The issued snapshot remains immutable. This creates a separate unpublished version for review before issue."
                          : action === "close"
                            ? "Close this completed order with a permanent closure timestamp."
                            : "Record this change in the purchase order history."}
                    </p>
                  </ActionForm>
                  <button
                    type="button"
                    className="mt-6 underline"
                    onClick={() => setAction("")}
                  >
                    Return to overview
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
      {tab === "Documents" ? (
        <DocumentsScreen
          identity={identity}
          entityType="PURCHASE_ORDER"
          entityId={id}
          apiPrefix={`${prefix}purchase-orders/${id}/documents`}
          readOnly={!manage || !draft || terminal}
          capabilities={{
            upload: manage && draft && !terminal,
            version: manage && draft && !terminal,
            download: true,
          }}
          documentType="PO_DOCUMENT"
          title={
            vendor
              ? "Issued purchase order documents"
              : "Purchase order documents"
          }
          description={
            vendor
              ? "Files belong to the published purchase order snapshot."
              : "Upload files to the unpublished draft before issue. Issued snapshots retain their pinned files."
          }
        />
      ) : null}
      {tab === "Versions & acknowledgment" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Version history</h2>
          {p.versions.map((v) => (
            <article key={v.id} className="space-y-4 rounded-lg border p-4">
              <h3 className="font-semibold">
                Version {v.version} ·{" "}
                {v.issuedAt ? "Issued" : "Unpublished draft"}
              </h3>
              <Facts>
                <Fact name="Title">{v.title}</Fact>
                <Fact name="Value">
                  {v.currencyCode} {v.value}
                </Fact>
                <Fact name="Description">{v.description}</Fact>
                <Fact name="Expected delivery">{v.expectedDeliveryDate}</Fact>
                <Fact name="Amendment reason">{v.reason}</Fact>
                <Fact name="Issued">{v.issuedAt}</Fact>
                <Fact name="Acknowledged">
                  {v.acknowledgedAt ?? "Not acknowledged"}
                </Fact>
                <Fact name="Acknowledgment notes">{v.acknowledgmentNotes}</Fact>
              </Facts>
            </article>
          ))}
        </section>
      ) : null}
      {tab === "Timeline" ? <Timeline items={p.history} /> : null}
      {tab === "Messages" ? (
        <RecordCommunication
          entityType="PURCHASE_ORDER"
          entityId={id}
          vendor={vendor}
        />
      ) : null}
    </>
  );
}
