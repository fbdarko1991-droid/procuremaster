"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  api,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Skeleton,
} from "@/features/identity/ui";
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
import type { ContractDetail } from "@/types/operations";
const reason: FormField = {
  name: "reason",
  label: "Reason",
  required: true,
  type: "textarea",
};
export function ContractScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["operations", "contract", id],
    queryFn: () => api<ContractDetail>(`contracts/${id}`),
  });
  const [tab, setTab] = useCommunicationTab(),
    [action, setAction] = useState(""),
    [documentType, setDocumentType] = useState<
      "CONTRACT_DOCUMENT" | "SIGNED_CONTRACT" | "AMENDMENT_DOCUMENT"
    >("CONTRACT_DOCUMENT");
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const c = query.data.data,
    manage = identity.permissions.includes("contracts.manage"),
    base = { expectedRevision: c.revision },
    current = c.status === "ACTIVE" || c.status === "EXPIRING_SOON";
  const fields: FormField[] = [
    { ...titleField, value: c.title },
    { ...descriptionField, value: c.description },
    { ...notesField, value: c.notes },
    { ...valueField, value: c.value },
    {
      name: "currencyCode",
      label: "Currency code",
      required: true,
      value: c.currencyCode,
    },
    {
      name: "startDate",
      label: "Start date",
      type: "date",
      required: true,
      value: c.startDate,
    },
    {
      name: "endDate",
      label: "End date",
      type: "date",
      required: true,
      value: c.endDate,
    },
  ];
  return (
    <>
      <PageHeader
        title={`${c.code} · ${c.title}`}
        description={`${c.vendorName} · ${c.procurementCode}`}
        metadata={`Version ${c.version} · ${c.currencyCode} ${c.value}`}
      >
        <div className="flex flex-wrap items-center gap-4">
          <Status value={c.status} />
          {identity.permissions.includes("performance.read") ? (
            <Link
              className="underline"
              href={`/performance/vendors/${c.vendorId}`}
            >
              Vendor scorecard
            </Link>
          ) : null}
          {identity.permissions.includes("renewals.read") ? (
            <Link
              className="underline"
              href={`/renewals?search=${encodeURIComponent(c.code)}`}
            >
              Renewal reviews
            </Link>
          ) : null}
        </div>
      </PageHeader>
      <Link className="mb-6 inline-block underline" href="/contracts">
        Back to contracts
      </Link>
      <Tabs
        tabs={[
          "Overview",
          "Documents",
          "Amendments & renewals",
          "Versions",
          ...(identity.permissions.includes("ai.read") ? ["AI review"] : []),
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
              <Fact name="Vendor">{c.vendorName}</Fact>
              <Fact name="Procurement">
                <Link
                  className="underline"
                  href={`/procurements/${c.procurementId}`}
                >
                  {c.procurementCode}
                </Link>
              </Fact>
              <Fact name="Department">{c.departmentName}</Fact>
              <Fact name="Contract dates">
                {c.startDate} – {c.endDate}
              </Fact>
              <Fact name="External signature recorded">
                {c.signedAt ?? "Not recorded"}
              </Fact>
              <Fact name="Description">{c.description}</Fact>
              {manage ? <Fact name="Internal notes">{c.notes}</Fact> : null}
            </Facts>
          </section>
          <section className={`${surface} mt-6`}>
            <h2 className="text-xl font-semibold">
              Financial summary · {c.financials.currencyCode}
            </h2>
            <Facts>
              <Fact name="Contract commitment">
                {c.financials.contractValue}
              </Fact>
              <Fact name="Purchase order value">
                {c.financials.totalPoValue}
              </Fact>
              <Fact name="Invoice value">{c.financials.totalInvoiceValue}</Fact>
              <Fact name="Invoice count">{c.financials.invoiceCount}</Fact>
            </Facts>
          </section>
          {manage ? (
            <section className={`${surface} mt-6`}>
              <h2 className="text-xl font-semibold">Contract actions</h2>
              <div className="flex flex-wrap gap-4">
                {c.status === "DRAFT" ? (
                  <>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setAction("save")}
                    >
                      Edit draft
                    </button>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setAction("pending_signature")}
                    >
                      Record pending external signature
                    </button>
                  </>
                ) : null}
                {c.status === "PENDING_SIGNATURE" ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setAction("activate")}
                  >
                    Record signature and activate
                  </button>
                ) : null}
                {current ? (
                  <>
                    <Link
                      className="underline"
                      href={`/purchase-orders/new?contractId=${c.id}`}
                    >
                      Create purchase order
                    </Link>
                    <button
                      type="button"
                      className="underline"
                      onClick={() => setAction("amend")}
                    >
                      Record amendment
                    </button>
                  </>
                ) : null}
                {current || c.status === "EXPIRED" ? (
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setAction("renew")}
                  >
                    Record renewal
                  </button>
                ) : null}
                {c.status !== "TERMINATED" ? (
                  <button
                    type="button"
                    className="text-destructive underline"
                    onClick={() => setAction("terminate")}
                  >
                    Terminate contract
                  </button>
                ) : null}
              </div>
              {action ? (
                <div key={`${action}:${c.revision}`} className="border-t pt-6">
                  {action === "save" ? (
                    <ActionForm
                      title="Save contract draft"
                      path={`contracts/${id}`}
                      method="PUT"
                      base={base}
                      fields={fields}
                      onSuccess={() => setAction("")}
                    />
                  ) : action === "amend" ? (
                    <ActionForm
                      title="Record contract amendment"
                      path={`contracts/${id}/amend`}
                      base={base}
                      idempotent
                      fields={[
                        reason,
                        {
                          name: "summary",
                          label: "Amendment summary",
                          required: true,
                          type: "textarea",
                        },
                        { ...valueField, value: c.value },
                        {
                          name: "startDate",
                          label: "Revised start date",
                          type: "date",
                          value: c.startDate,
                        },
                        {
                          name: "endDate",
                          label: "Revised end date",
                          type: "date",
                          value: c.endDate,
                        },
                        {
                          name: "effectiveDate",
                          label: "Effective date",
                          type: "date",
                          required: true,
                        },
                      ]}
                      onSuccess={() => setAction("")}
                    />
                  ) : action === "renew" ? (
                    <ActionForm
                      title="Record contract renewal"
                      path={`contracts/${id}/renew`}
                      base={base}
                      idempotent
                      fields={[
                        {
                          name: "renewedEndDate",
                          label: "Renewed end date",
                          type: "date",
                          required: true,
                          min: c.endDate,
                        },
                        reason,
                      ]}
                      onSuccess={() => setAction("")}
                    />
                  ) : (
                    <ActionForm
                      title={
                        action === "activate"
                          ? "Record signature and activate"
                          : action === "terminate"
                            ? "Confirm termination"
                            : "Record pending signature"
                      }
                      path={`contracts/${id}/transition`}
                      base={{ ...base, action }}
                      fields={
                        action === "activate"
                          ? [
                              {
                                name: "signedAt",
                                label: "External signature date and time",
                                type: "datetime-local",
                                required: true,
                                hint: "Upload the actual signed contract file in Documents first.",
                              },
                            ]
                          : action === "terminate"
                            ? [reason]
                            : []
                      }
                      onSuccess={() => setAction("")}
                    >
                      <p>
                        {action === "activate"
                          ? "Activation verifies an actual signed contract file, the recorded external signature and valid contract dates."
                          : action === "pending_signature"
                            ? "Record that signature collection is taking place externally. This does not execute an electronic signature."
                            : "Termination is recorded permanently with your reason."}
                      </p>
                    </ActionForm>
                  )}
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
        <div className="space-y-6">
          {manage ? (
            <Field
              id="contract-document-type"
              label="Document type for new uploads"
            >
              <select
                id="contract-document-type"
                className={inputClass}
                value={documentType}
                onChange={(event) =>
                  setDocumentType(event.target.value as typeof documentType)
                }
              >
                <option value="CONTRACT_DOCUMENT">Contract document</option>
                <option value="SIGNED_CONTRACT">Signed contract</option>
                <option value="AMENDMENT_DOCUMENT">Amendment document</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Choose Signed contract for the actual externally signed file
                required for activation.
              </p>
            </Field>
          ) : null}
          <DocumentsScreen
            key={documentType}
            identity={identity}
            entityType="CONTRACT"
            entityId={id}
            apiPrefix={`contracts/${id}/documents`}
            readOnly={!manage}
            capabilities={{ upload: manage, version: manage, download: true }}
            documentType={documentType}
            allowedMimeTypes={[
              "application/pdf",
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ]}
            title="Contract documents"
            description="Upload the agreement and supporting PDF or DOCX files."
          />
        </div>
      ) : null}
      {tab === "Amendments & renewals" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Amendments</h2>
          {c.amendments.length ? (
            c.amendments.map((a) => (
              <article key={a.id} className="space-y-2 border-t pt-4">
                <h3 className="font-semibold">
                  {a.code} · {a.status}
                </h3>
                <p>{a.summary}</p>
                <p>Reason: {a.reason}</p>
                <p>
                  {c.currencyCode} {a.previousValue} → {a.revisedValue} ·
                  effective {a.effectiveDate}
                </p>
              </article>
            ))
          ) : (
            <p>No amendments recorded.</p>
          )}
          <h2 className="text-xl font-semibold">Renewals</h2>
          {c.renewals.length ? (
            c.renewals.map((r) => (
              <article key={r.id} className="space-y-2 border-t pt-4">
                <h3 className="font-semibold">
                  {r.code} · {r.status}
                </h3>
                <p>
                  {r.previousEndDate} → {r.renewedEndDate}
                </p>
                <p>Reason: {r.reason}</p>
              </article>
            ))
          ) : (
            <p>No renewals recorded.</p>
          )}
        </section>
      ) : null}
      {tab === "Versions" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Retained contract versions</h2>
          {c.versions.map((v) => (
            <details key={v.id} className="rounded-lg border p-4">
              <summary className="cursor-pointer font-medium">
                Version {v.version} · {v.reason} ·{" "}
                {new Date(v.createdAt).toLocaleString()}
              </summary>
              <dl className="mt-4 space-y-4">
                {Object.entries(v.snapshot)
                  .filter(([key]) =>
                    [
                      "title",
                      "description",
                      "value",
                      "currencyCode",
                      "startDate",
                      "endDate",
                      "status",
                      ...(manage ? ["notes"] : []),
                    ].includes(key),
                  )
                  .map(([key, value]) => (
                    <Fact key={key} name={key.replace(/([A-Z])/g, " $1")}>
                      {typeof value === "string" || typeof value === "number"
                        ? String(value)
                        : JSON.stringify(value)}
                    </Fact>
                  ))}
              </dl>
            </details>
          ))}
        </section>
      ) : null}
      {tab === "AI review" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Contract clause review</h2>
          <p>
            AI results are advisory and require human review. Actual processing
            status appears below.
          </p>
          {c.aiJobs.length ? (
            <ul className="space-y-4">
              {c.aiJobs.map((j) => (
                <li key={j.id}>
                  <Link className="underline" href={`/ai/jobs/${j.id}`}>
                    {j.code} · {j.entityLabel}
                  </Link>{" "}
                  <Status value={j.status} />
                  {j.failureReason ? (
                    <p role="alert">{j.failureReason}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p>
              No contract extraction job has been queued for the current files.
            </p>
          )}
        </section>
      ) : null}
      {tab === "Timeline" ? <Timeline items={c.history} /> : null}
      {tab === "Messages" ? (
        <RecordCommunication entityType="CONTRACT" entityId={id} />
      ) : null}
    </>
  );
}
