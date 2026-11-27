"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { DocumentsScreen } from "@/features/documents/documents-screen";
import {
  api,
  Empty,
  ErrorNotice,
  Field,
  inputClass,
  PageHeader,
  Panel,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import type { Identity } from "@/types/identity";
import type { VendorIdentity } from "@/types/vendor";
import type { ProposalDetail, ProposalClarification } from "@/types/proposals";
import { useClock } from "./use-clock";
const date = (s: string | null) =>
  s ? new Date(s).toLocaleString() : "Not submitted";
export function ProposalDetailScreen({
  id,
  kind,
  vendorIdentity,
  identity,
}: {
  id: string;
  kind: "vendor" | "manager";
  vendorIdentity?: VendorIdentity;
  identity?: Identity;
}) {
  const now = useClock();
  const vendor = kind === "vendor",
    prefix = `${vendor ? "vendor/" : ""}proposals/${id}`,
    cache = useQueryClient();
  const query = useQuery({
    queryKey: ["proposal", kind, id],
    queryFn: () => api<ProposalDetail>(prefix),
  });
  const [tab, setTab] = useCommunicationTab(),
    [versionId, setVersionId] = useState(""),
    [action, setAction] = useState<"withdraw" | "request" | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const canManage =
    !vendor && !!identity?.permissions.includes("proposals.manage");
  async function mutate(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      const result = await api<ProposalDetail>(path, body);
      cache.setQueryData(["proposal", kind, id], result);
      await cache.invalidateQueries({ queryKey: ["proposals"] });
      setAction(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update proposal.");
      throw e;
    } finally {
      setBusy(false);
    }
  }
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const record = query.data.data,
    version =
      record.versions.find((v) => v.id === versionId) ??
      record.versions.find(
        (v) => v.versionNumber === record.currentVersionNumber,
      ) ??
      record.versions[0];
  const editable =
    vendor &&
    !record.locked &&
    new Date(record.deadline).getTime() > now &&
    !["WITHDRAWN", "SELECTED", "NOT_SHORTLISTED"].includes(record.status);
  return (
    <>
      <PageHeader
        title={`${record.code ?? "Private draft"} · ${record.title || "Untitled proposal"}`}
        description={`${record.vendorName} · ${record.rfpCode} · ${record.rfpTitle}`}
        metadata={`${record.status.replaceAll("_", " ")} · Published deadline ${date(record.deadline)}`}
      >
        <div className="flex flex-wrap gap-4">
          {editable ? (
            <Link className="underline" href={`/vendor/proposals/${id}/edit`}>
              Edit private draft
            </Link>
          ) : null}
          {canManage && ["SUBMITTED", "UPDATED"].includes(record.status) ? (
            <Button
              disabled={busy}
              onClick={() =>
                void mutate(`${prefix}/review`, {
                  expectedRevision: record.revision,
                }).catch(() => undefined)
              }
            >
              Begin review
            </Button>
          ) : null}
          {canManage &&
          record.currentVersionNumber > 0 &&
          !["WITHDRAWN", "SELECTED"].includes(record.status) ? (
            <Button
              className={secondaryClass}
              onClick={() => setAction("request")}
            >
              Request clarification
            </Button>
          ) : null}
          {vendor && !["WITHDRAWN", "SELECTED"].includes(record.status) ? (
            <Button
              className={secondaryClass}
              onClick={() => setAction("withdraw")}
            >
              Withdraw proposal
            </Button>
          ) : null}
        </div>
      </PageHeader>
      {error ? <ErrorNotice message={error} /> : null}
      {record.locked ? (
        <p className="mb-6 rounded-lg border bg-white p-4">
          Proposal content is locked. Only a published RFP deadline extension
          can reopen editing. Clarification records do not change the submitted
          package. Withdrawal remains subject to final selection.
        </p>
      ) : null}
      <div
        role="tablist"
        aria-label="Proposal sections"
        className="mb-6 flex flex-wrap gap-2 border-b"
      >
        {["Overview", "Documents", "Versions", "Timeline", "Messages"].map(
          (t) => (
            <button
              key={t}
              role="tab"
              id={`proposal-tab-${t}`}
              aria-controls="proposal-tabpanel"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-t-lg px-4 py-3 ${tab === t ? "bg-primary font-semibold" : "bg-white"}`}
            >
              {t === "Messages" ? "Messages · Clarifications" : t}
            </button>
          ),
        )}
      </div>
      <section
        role="tabpanel"
        id="proposal-tabpanel"
        aria-labelledby={`proposal-tab-${tab}`}
      >
        {tab === "Overview" ? (
          <div className="space-y-6">
            <section className="rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-xl font-semibold">
                {vendor && record.draft
                  ? "Private draft overview"
                  : "Submitted package overview"}
              </h2>
              <dl className="grid gap-6 md:grid-cols-3">
                {[
                  ["Vendor", record.vendorName],
                  ["RFP", `${record.rfpCode} · ${record.rfpTitle}`],
                  ["Status", record.status],
                  ["Submitted", date(record.submittedAt)],
                  [
                    "Current submitted version",
                    String(record.currentVersionNumber),
                  ],
                  [
                    "Pricing",
                    `${vendor && record.draft ? record.draft.currencyCode : (version?.currencyCode ?? record.currencyCode)} ${vendor && record.draft ? (record.draft.proposedValue ?? "Not provided") : (version?.proposedValue ?? record.proposedValue ?? "Not provided")}`,
                  ],
                  [
                    "AI readiness",
                    `${record.aiStatus} · Analysis is available in a later release.`,
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-2">{value}</dd>
                  </div>
                ))}
              </dl>
              <h3 className="mb-2 mt-6 font-semibold">Executive summary</h3>
              <p className="whitespace-pre-wrap">
                {vendor && record.draft
                  ? record.draft.executiveSummary
                  : version?.executiveSummary || "No submitted summary."}
              </p>
            </section>
            {vendor ? (
              <section className="rounded-xl border bg-white p-6">
                <h2 className="mb-4 text-xl font-semibold">
                  Stored completeness
                </h2>
                <ul className="space-y-2">
                  {record.completeness.missing.length ? (
                    record.completeness.missing.map((m) => (
                      <li key={m}>Missing · {m}</li>
                    ))
                  ) : (
                    <li>
                      Required fields and validated documents are complete.
                    </li>
                  )}
                </ul>
                {record.currentVersionNumber > 0 ? (
                  <p className="mt-4">
                    Private edits do not replace submitted version{" "}
                    {record.currentVersionNumber}. Submit an update before the
                    published deadline to publish changes.
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}
        {tab === "Documents" ? (
          <>
            <VersionPicker
              record={record}
              value={versionId}
              onChange={setVersionId}
              vendor={vendor}
            />
            {!vendor && !version ? (
              <Empty
                title="No submitted package"
                description="Private drafts are unavailable to procurement reviewers."
              />
            ) : (
              <DocumentsScreen
                key={versionId || "default"}
                apiPrefix={`${prefix}/documents`}
                submittedVersionId={
                  versionId || (!vendor ? version?.id : undefined)
                }
                capabilities={{ upload: false, version: false, download: true }}
                versionsEnabled={false}
                readOnly
                title={
                  versionId || !vendor
                    ? "Submitted package documents"
                    : "Current private draft files"
                }
                description={
                  versionId || !vendor
                    ? "Exact file versions retained with this submission, including its pinned company compliance documents."
                    : "These files are private until an explicit proposal submission."
                }
              />
            )}
          </>
        ) : null}
        {tab === "Versions" ? (
          <section className="rounded-xl border bg-white p-6">
            <h2 className="mb-6 text-xl font-semibold">
              Immutable submission versions
            </h2>
            {record.versions.length ? (
              <div className="space-y-6">
                {record.versions.map((v) => (
                  <article key={v.id} className="rounded-lg border p-4">
                    <h3 className="font-semibold">
                      Version {v.versionNumber} · {v.title}
                    </h3>
                    <p className="my-2 text-xs text-muted-foreground">
                      {date(v.createdAt)} · {v.authorName} · {v.currencyCode}{" "}
                      {v.proposedValue}
                    </p>
                    <p className="whitespace-pre-wrap">
                      {v.submissionNotes || "No change notes provided."}
                    </p>
                    <Button
                      className={`${secondaryClass} mt-4`}
                      onClick={() => {
                        setVersionId(v.id);
                        setTab("Documents");
                      }}
                    >
                      Open version {v.versionNumber} documents
                    </Button>
                  </article>
                ))}
              </div>
            ) : (
              <Empty
                title="No submitted versions"
                description="The first successful submission creates an immutable package."
              />
            )}
          </section>
        ) : null}
        {tab === "Timeline" ? (
          <div className="space-y-6">
            {[
              ["Activity history", record.history],
              ["Late content attempts", record.lateAttempts],
            ].map(([title, events]) =>
              typeof title === "string" &&
              Array.isArray(events) &&
              (title !== "Late content attempts" || !vendor) ? (
                <section key={title} className="rounded-xl border bg-white p-6">
                  <h2 className="mb-4 text-xl font-semibold">{title}</h2>
                  {events.length ? (
                    <ol className="space-y-4">
                      {events.map((event) => (
                        <li key={event.id} className="border-l pl-4">
                          <p className="text-xs text-muted-foreground">
                            {date(event.createdAt)} · {event.actorName}
                          </p>
                          <p className="mt-2">{event.description}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-muted-foreground">No recorded events.</p>
                  )}
                </section>
              ) : null,
            )}
          </div>
        ) : null}
        {tab === "Messages" ? (
          <div className="space-y-6">
            <RecordCommunication
              entityType="PROPOSAL"
              entityId={id}
              vendor={vendor}
            />
            <p className="rounded-lg border bg-white p-4">
              Clarification requests and responses are separate from the
              submitted package, including after the deadline.
            </p>
            {record.clarifications.length ? (
              record.clarifications.map((c) => (
                <Clarification
                  key={c.id}
                  item={c}
                  prefix={prefix}
                  vendor={vendor}
                  canManage={canManage}
                  canRespond={!!vendorIdentity && record.status !== "WITHDRAWN"}
                  mutate={mutate}
                  busy={busy}
                />
              ))
            ) : (
              <Empty
                title="No clarifications"
                description="Requests from procurement reviewers and your responses appear here."
              />
            )}
          </div>
        ) : null}
      </section>
      {action ? (
        <ActionPanel
          action={action}
          busy={busy}
          onClose={() => setAction(null)}
          onSave={(values) =>
            mutate(
              action === "withdraw"
                ? `${prefix}/withdraw`
                : `${prefix}/clarifications`,
              { expectedRevision: record.revision, ...values },
            )
          }
        />
      ) : null}
    </>
  );
}
function VersionPicker({
  record,
  value,
  onChange,
  vendor,
}: {
  record: ProposalDetail;
  value: string;
  onChange: (s: string) => void;
  vendor: boolean;
}) {
  return (
    <div className="mb-6 max-w-md">
      <Field id="package-version" label="Document package">
        <select
          id="package-version"
          className={inputClass}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">
            {vendor
              ? "Current private draft files"
              : "Latest submitted package"}
          </option>
          {record.versions.map((v) => (
            <option key={v.id} value={v.id}>
              Submitted version {v.versionNumber} · {date(v.createdAt)}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
function ActionPanel({
  action,
  busy,
  onClose,
  onSave,
}: {
  action: "withdraw" | "request";
  busy: boolean;
  onClose: () => void;
  onSave: (values: Record<string, string>) => Promise<void>;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Record<string, string>>({ mode: "onChange" });
  const [error, setError] = useState("");
  return (
    <Panel
      title={
        action === "withdraw" ? "Withdraw proposal" : "Request clarification"
      }
      onClose={onClose}
    >
      <form
        className="space-y-6"
        onSubmit={handleSubmit(async (values) => {
          try {
            await onSave(values);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to save.");
          }
        })}
      >
        {error ? <ErrorNotice message={error} /> : null}
        {action === "withdraw" ? (
          <>
            <p>
              Withdrawal is permanent for this RFP in this release. It is
              available only before any proposal is selected, including after
              the submission deadline.
            </p>
            <Field
              id="reason"
              label="Withdrawal reason"
              required
              error={errors.reason?.message}
            >
              <textarea
                id="reason"
                className={`${inputClass} h-auto py-3`}
                rows={5}
                {...register("reason", {
                  required: "Enter a withdrawal reason.",
                  maxLength: 10000,
                })}
              />
            </Field>
          </>
        ) : (
          <>
            <Field
              id="subject"
              label="Subject"
              required
              error={errors.subject?.message}
            >
              <input
                id="subject"
                className={inputClass}
                {...register("subject", {
                  required: "Enter a subject.",
                  maxLength: 255,
                })}
              />
            </Field>
            <Field
              id="request"
              label="Clarification request"
              required
              error={errors.request?.message}
            >
              <textarea
                id="request"
                rows={8}
                className={`${inputClass} h-auto py-3`}
                {...register("request", {
                  required: "Enter your request.",
                  maxLength: 10000,
                })}
              />
            </Field>
          </>
        )}
        <Button type="submit" disabled={busy}>
          {action === "withdraw"
            ? "Confirm withdrawal"
            : "Send clarification request"}
        </Button>
      </form>
    </Panel>
  );
}
function Clarification({
  item,
  prefix,
  vendor,
  canManage,
  canRespond,
  mutate,
  busy,
}: {
  item: ProposalClarification;
  prefix: string;
  vendor: boolean;
  canManage: boolean;
  canRespond: boolean;
  mutate: (p: string, b: unknown) => Promise<void>;
  busy: boolean;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ response: string; comment: string }>({ mode: "onChange" });
  const [error, setError] = useState("");
  const open = item.status !== "CLOSED",
    respondable = open && !item.response && vendor && canRespond;
  return (
    <article className="rounded-xl border bg-white p-6">
      <h2 className="text-xl font-semibold">{item.subject}</h2>
      <p className="my-2 text-xs text-muted-foreground">
        {item.status.replaceAll("_", " ")} · Requested {date(item.requestedAt)}{" "}
        by {item.requestedByName}
      </p>
      <p className="mb-6 whitespace-pre-wrap">{item.request}</p>
      {item.response ? (
        <>
          <h3 className="font-semibold">Vendor response</h3>
          <p className="my-2 text-xs text-muted-foreground">
            {item.respondedByName} · {date(item.respondedAt)}
          </p>
          <p className="mb-6 whitespace-pre-wrap">{item.response}</p>
        </>
      ) : null}
      {error ? <ErrorNotice message={error} /> : null}
      {respondable || (canManage && open) ? (
        <form
          className="mb-6 max-w-4xl space-y-4"
          onSubmit={handleSubmit(async (values) => {
            try {
              await mutate(
                `${prefix}/clarifications/${item.id}/${vendor ? "respond" : "close"}`,
                {
                  expectedRevision: item.revision,
                  ...(vendor
                    ? { response: values.response }
                    : {
                        ...(values.comment ? { comment: values.comment } : {}),
                      }),
                },
              );
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : "Unable to save clarification.",
              );
            }
          })}
        >
          <Field
            id={`clarification-${item.id}`}
            label={vendor ? "Your response" : "Closing comment (optional)"}
            required={vendor}
            error={errors.response?.message}
          >
            <textarea
              id={`clarification-${item.id}`}
              rows={5}
              className={`${inputClass} h-auto py-3`}
              {...register(vendor ? "response" : "comment", {
                required: vendor ? "Enter a response." : false,
                maxLength: 10000,
              })}
            />
          </Field>
          <Button type="submit" disabled={busy}>
            {vendor ? "Send clarification response" : "Close clarification"}
          </Button>
        </form>
      ) : null}
      <DocumentsScreen
        apiPrefix={`${prefix}/clarifications/${item.id}/documents`}
        title="Clarification supporting files"
        description="Separately attributed clarification files. These do not replace submission documents."
        capabilities={{
          upload: open && (vendor ? canRespond : canManage),
          version: open && (vendor ? canRespond : canManage),
          download: true,
        }}
        readOnly={!open || !(vendor ? canRespond : canManage)}
        versionsEnabled={!vendor}
      />
    </article>
  );
}
