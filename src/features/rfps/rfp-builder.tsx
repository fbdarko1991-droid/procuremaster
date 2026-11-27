"use client";
import { RecordCommunication } from "@/features/communication/record-communication";
import { useCommunicationTab } from "@/features/communication/model";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  PageHeader,
  Field,
  ErrorNotice,
  Skeleton,
  inputClass,
  secondaryClass,
} from "@/features/identity/ui";
import { DocumentAttachments } from "@/features/documents/document-attachments";
import { criteriaTotal, textDocument } from "@/lib/rfps/content";
import type { Identity } from "@/types/identity";
import type {
  RfpDetail,
  RfpSection,
  RfpSectionKey,
  Criterion,
} from "@/types/procurement";
const RichTextEditor = dynamic(
  () =>
    import("@/components/ui/rich-text-editor").then(
      (module) => module.RichTextEditor,
    ),
  { ssr: false, loading: () => <Skeleton /> },
);
type Draft = {
  title: string;
  submissionDeadline: string;
  sections: RfpSection[];
  criteria: Criterion[];
  changeSummary: string;
  generatedByAi: boolean;
};
function localDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
function initial(record: RfpDetail): Draft {
  return {
    title: record.title,
    submissionDeadline: localDate(record.submissionDeadline),
    sections: record.sections,
    criteria: record.criteria,
    changeSummary: "Draft update",
    generatedByAi: record.generatedByAi,
  };
}
export function RfpBuilderScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["rfp", id],
    queryFn: () => api<RfpDetail>(`rfps/${id}`),
    refetchOnWindowFocus: false,
  });
  if (query.isPending) return <Skeleton />;
  if (query.error)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  return query.data ? (
    <Builder key={id} record={query.data.data} identity={identity} />
  ) : null;
}
function Builder({
  record,
  identity,
}: {
  record: RfpDetail;
  identity: Identity;
}) {
  const [server, setServer] = useState(record),
    [draft, setDraft] = useState(() => initial(record)),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [actionBusy, setActionBusy] = useState(false),
    [autosavePaused, setAutosavePaused] = useState(false),
    [conflict, setConflict] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [tab, setTab] = useCommunicationTab(),
    [selected, setSelected] = useState<RfpSectionKey>("overview"),
    [proposal, setProposal] = useState<RfpSection[]>([]),
    [generating, setGenerating] = useState(false);
  const { register, handleSubmit } = useForm<{ comment: string }>({
    defaultValues: { comment: "" },
  });
  const live = useRef({ draft, server, dirty, conflict });
  useEffect(() => {
    live.current = { draft, server, dirty, conflict };
  }, [draft, server, dirty, conflict]);
  const [now] = useState(() => Date.now());
  const locked = useRef(false),
    generation = useRef(0);
  const editable =
    identity.permissions.includes("rfps.manage") &&
    ["DRAFT", "UNDER_REVIEW"].includes(server.status);
  function edit(change: Partial<Draft>) {
    if (actionBusy) return;
    generation.current++;
    setDraft((value) => ({ ...value, ...change }));
    setDirty(true);
    setNotice("");
    setAutosavePaused(false);
  }
  async function save(): Promise<RfpDetail | null> {
    if (locked.current || live.current.conflict || !editable) return null;
    if (!live.current.dirty) return live.current.server;
    locked.current = true;
    setBusy(true);
    setError("");
    const snapshot = live.current.draft,
      stamp = generation.current;
    try {
      const result = await api<RfpDetail>(
        `rfps/${server.id}`,
        {
          ...snapshot,
          expectedRevision: live.current.server.revision,
          submissionDeadline: snapshot.submissionDeadline
            ? new Date(snapshot.submissionDeadline).toISOString()
            : null,
        },
        "PUT",
      );
      setServer(result.data);
      live.current.server = result.data;
      if (generation.current === stamp) {
        setDirty(false);
        live.current.dirty = false;
      }
      setNotice("Saved as a new version.");
      return result.data;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        setConflict(true);
        live.current.conflict = true;
        setError(
          "Another editor changed this RFP. Your edits remain here. Reload the current version before saving again.",
        );
      } else {
        setError((error as Error).message);
        setAutosavePaused(true);
      }
      return null;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!dirty || !editable || conflict || busy || autosavePaused) return;
    const timer = setTimeout(() => {
      void save();
    }, 2000);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (live.current.dirty) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, []);
  async function transition(
    action: "publish" | "close" | "begin_revision",
    comment: string,
  ) {
    if (locked.current) return;
    const saved = await save();
    if (live.current.dirty || live.current.conflict) return;
    locked.current = true;
    setBusy(true);
    setActionBusy(true);
    setError("");
    try {
      const result = await api<RfpDetail>(`rfps/${server.id}/actions`, {
        expectedRevision: saved?.revision ?? live.current.server.revision,
        action,
        comment,
      });
      setServer(result.data);
      setDraft(initial(result.data));
      setDirty(false);
      setNotice(
        action === "publish"
          ? "RFP published."
          : action === "close"
            ? "RFP closed."
            : "A versioned revision is ready to edit.",
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      locked.current = false;
      setBusy(false);
      setActionBusy(false);
    }
  }
  async function generate(sectionKey?: RfpSectionKey) {
    setGenerating(true);
    setError("");
    try {
      const result = await api<{ sections: RfpSection[] }>(
        `rfps/${server.id}/generate`,
        sectionKey ? { sectionKey } : {},
      );
      setProposal(result.data.sections);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setGenerating(false);
    }
  }
  async function restore(versionId: string) {
    if (locked.current || dirty) return;
    locked.current = true;
    setBusy(true);
    setActionBusy(true);
    setError("");
    try {
      const result = await api<RfpDetail>(`rfps/${server.id}/restore`, {
        expectedRevision: server.revision,
        versionId,
        changeSummary: "Restored a previous version",
      });
      setServer(result.data);
      setDraft(initial(result.data));
      setNotice("Previous content restored as a new version.");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      locked.current = false;
      setBusy(false);
      setActionBusy(false);
    }
  }
  const total = criteriaTotal(draft.criteria),
    section =
      draft.sections.find((section) => section.key === selected) ??
      draft.sections[0];
  const publishReady =
    total === 100 &&
    draft.sections.length === 9 &&
    draft.sections.every((section) => section.body.trim()) &&
    draft.title.trim() &&
    draft.submissionDeadline &&
    new Date(draft.submissionDeadline).getTime() > now;
  return (
    <>
      <PageHeader
        title={server.code}
        description={server.title}
        metadata={`${server.status.replaceAll("_", " ")} · Version ${server.versionNumber} · Revision ${server.revision}`}
      >
        <div className="flex flex-wrap gap-2">
          <Link
            className="inline-flex h-12 items-center rounded-lg border bg-white px-4"
            href={`/procurements/${server.procurementRequestId}`}
          >
            {server.procurementCode}
          </Link>
          {["pdf", "docx"].map((format) => (
            <a
              key={format}
              className="inline-flex h-12 items-center rounded-lg border bg-white px-4"
              href={`/api/v1/rfps/${server.id}/export?format=${format}`}
            >
              Export {format.toUpperCase()}
            </a>
          ))}
        </div>
      </PageHeader>
      {error ? (
        <div className="mb-4">
          <ErrorNotice message={error} />
          {conflict ? (
            <Button
              className={`${secondaryClass} mt-4`}
              onClick={() => {
                if (
                  window.confirm(
                    "Discard your unsaved edits and load the latest RFP?",
                  )
                )
                  window.location.reload();
              }}
            >
              Reload current version
            </Button>
          ) : null}
        </div>
      ) : null}
      <p role="status" className="mb-4 text-xs text-muted-foreground">
        {busy
          ? "Saving…"
          : dirty
            ? "Unsaved edits · autosave in 2 seconds"
            : notice || "All changes saved"}
      </p>
      <div
        className="mb-6 flex gap-6 border-b"
        role="tablist"
        aria-label="RFP details"
      >
        {["Overview", "Documents", "Timeline", "Messages", "Versions"].map(
          (item) => (
            <button
              key={item}
              role="tab"
              aria-selected={item === tab}
              className={`border-b-2 px-2 py-4 font-medium ${item === tab ? "border-primary" : "border-transparent text-muted-foreground"}`}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ),
        )}
      </div>
      {tab === "Overview" ? (
        <>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="space-y-6 rounded-xl border bg-white p-6">
              <Field label="RFP title" id="rfp-title" required>
                <input
                  id="rfp-title"
                  maxLength={255}
                  className={inputClass}
                  value={draft.title}
                  disabled={!editable || conflict || actionBusy}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </Field>
              <Field label="Submission deadline" id="rfp-deadline" required>
                <input
                  id="rfp-deadline"
                  type="datetime-local"
                  className={inputClass}
                  value={draft.submissionDeadline}
                  disabled={!editable || conflict || actionBusy}
                  onChange={(e) => edit({ submissionDeadline: e.target.value })}
                />
              </Field>
              <Field label="Section" id="rfp-section">
                <select
                  id="rfp-section"
                  className={inputClass}
                  value={section?.key}
                  onChange={(e) => setSelected(e.target.value as RfpSectionKey)}
                >
                  {draft.sections.map((section) => (
                    <option key={section.key} value={section.key}>
                      {section.title}
                      {section.aiGenerated ? " · AI draft" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              {section ? (
                <div className="space-y-3">
                  <h2 className="text-lg font-semibold">
                    {section.title}{" "}
                    {section.aiGenerated ? (
                      <span className="rounded-full bg-ai-accent px-3 py-1 text-xs">
                        AI assisted
                      </span>
                    ) : null}
                  </h2>
                  <RichTextEditor
                    label={section.title}
                    value={section.richText || textDocument(section.body)}
                    disabled={!editable || conflict || actionBusy}
                    onChange={(richText, body) =>
                      edit({
                        sections: draft.sections.map((s) =>
                          s.key === section.key ? { ...s, body, richText } : s,
                        ),
                      })
                    }
                  />
                </div>
              ) : null}
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Evaluation criteria</h2>
                {draft.criteria.map((criterion, index) => (
                  <div className="flex items-end gap-3" key={index}>
                    <div className="flex-1">
                      <Field
                        label={`Criterion ${index + 1}`}
                        id={`criterion-${index}`}
                      >
                        <input
                          id={`criterion-${index}`}
                          className={inputClass}
                          value={criterion.name}
                          disabled={!editable || conflict || actionBusy}
                          onChange={(e) =>
                            edit({
                              criteria: draft.criteria.map((c, i) =>
                                i === index
                                  ? { ...c, name: e.target.value }
                                  : c,
                              ),
                            })
                          }
                        />
                      </Field>
                    </div>
                    <div className="w-24">
                      <Field label="Weight %" id={`weight-${index}`}>
                        <input
                          id={`weight-${index}`}
                          inputMode="decimal"
                          className={inputClass}
                          value={criterion.weight}
                          disabled={!editable || conflict || actionBusy}
                          onChange={(e) =>
                            edit({
                              criteria: draft.criteria.map((c, i) =>
                                i === index
                                  ? { ...c, weight: e.target.value }
                                  : c,
                              ),
                            })
                          }
                        />
                      </Field>
                    </div>
                    {editable ? (
                      <Button
                        className={secondaryClass}
                        disabled={draft.criteria.length === 1 || conflict}
                        aria-label={`Remove criterion ${index + 1}`}
                        onClick={() =>
                          edit({
                            criteria: draft.criteria.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        Remove
                      </Button>
                    ) : null}
                  </div>
                ))}
                <p
                  className={
                    total === 100 ? "text-success" : "text-destructive"
                  }
                >
                  Total: {Number.isFinite(total) ? total : "Invalid"}% · 100%
                  required to publish
                </p>
                {editable ? (
                  <Button
                    className={secondaryClass}
                    disabled={draft.criteria.length >= 50 || conflict}
                    onClick={() =>
                      edit({
                        criteria: [
                          ...draft.criteria,
                          { name: "New criterion", weight: "0" },
                        ],
                      })
                    }
                  >
                    Add criterion
                  </Button>
                ) : null}
              </div>
              {editable ? (
                <>
                  <Field label="Change summary" id="rfp-summary">
                    <input
                      id="rfp-summary"
                      className={inputClass}
                      value={draft.changeSummary}
                      maxLength={1000}
                      disabled={conflict}
                      onChange={(e) => edit({ changeSummary: e.target.value })}
                    />
                  </Field>
                  <Button
                    disabled={busy || !dirty || conflict}
                    onClick={() => void save()}
                  >
                    Save RFP draft
                  </Button>
                </>
              ) : null}
            </div>
            <aside className="space-y-4 rounded-xl border bg-ai-accent/10 p-6">
              <h2 className="text-lg font-semibold">AI drafting assistant</h2>
              <p>
                Generate a proposed draft from the approved procurement request.
                Review each section before accepting it.
              </p>
              <p className="text-xs text-muted-foreground">
                Confidence: not provided by the drafting model. Review
                assumptions, deadlines and terms before publishing.
              </p>
              <p className="text-xs">
                Generation uses the saved approved requirement and current saved
                RFP criteria. Save your changes first to include them.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  className="bg-ai-accent text-foreground"
                  disabled={
                    !editable || generating || conflict || dirty || busy
                  }
                  onClick={() => void generate()}
                >
                  Generate draft
                </Button>
                <Button
                  className="border bg-white text-foreground"
                  disabled={
                    !editable || generating || conflict || dirty || busy
                  }
                  onClick={() => void generate(section?.key)}
                >
                  Regenerate section
                </Button>
              </div>
              {generating ? (
                <p role="status">Preparing draft proposals…</p>
              ) : null}
              {proposal.map((proposed) => (
                <div
                  key={proposed.key}
                  className="space-y-3 rounded-lg border bg-white p-4"
                >
                  <h3 className="font-semibold">
                    {proposed.title} · Proposed AI draft
                  </h3>
                  <p className="max-h-64 overflow-auto whitespace-pre-wrap text-sm">
                    {proposed.body}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Accepting replaces the current section and saves a new
                    version.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      disabled={!editable || conflict || actionBusy}
                      onClick={() => {
                        edit({
                          sections: draft.sections.map((s) =>
                            s.key === proposed.key ? proposed : s,
                          ),
                          generatedByAi: true,
                          changeSummary: `Accepted AI proposal: ${proposed.title}`,
                        });
                        setProposal((value) =>
                          value.filter((s) => s.key !== proposed.key),
                        );
                      }}
                    >
                      Accept section
                    </Button>
                    <Button
                      className={secondaryClass}
                      onClick={() =>
                        setProposal((value) =>
                          value.filter((s) => s.key !== proposed.key),
                        )
                      }
                    >
                      Discard
                    </Button>
                  </div>
                </div>
              ))}
            </aside>
          </div>
          <form
            className="mt-6 space-y-4 rounded-xl border bg-white p-6"
            onSubmit={(event) =>
              void handleSubmit((value) =>
                transition("publish", value.comment),
              )(event)
            }
          >
            <Field
              label="Publication or revision comment"
              id="rfp-action-comment"
            >
              <input
                id="rfp-action-comment"
                className={inputClass}
                maxLength={10000}
                {...register("comment")}
              />
            </Field>
            <p className="text-xs text-muted-foreground">
              A deadline extension requires a reason here and a new publication.
              Proposal editing reopens only after that version is published.
            </p>
            <div className="flex flex-wrap gap-3">
              {editable && identity.permissions.includes("rfps.publish") ? (
                <Button
                  type="submit"
                  disabled={!publishReady || busy || conflict}
                >
                  Publish RFP
                </Button>
              ) : null}
              {server.status === "PUBLISHED" &&
              identity.permissions.includes("rfps.manage") ? (
                <>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void handleSubmit((value) =>
                        transition("begin_revision", value.comment),
                      )()
                    }
                  >
                    Begin versioned revision
                  </Button>
                  <Button
                    className={secondaryClass}
                    disabled={busy}
                    onClick={() =>
                      void handleSubmit((value) =>
                        transition("close", value.comment),
                      )()
                    }
                  >
                    Close RFP
                  </Button>
                </>
              ) : null}
            </div>
            {editable && !publishReady ? (
              <p className="text-xs text-muted-foreground">
                Complete all nine sections, set a future deadline, and make
                evaluation weights total 100% to publish.
              </p>
            ) : null}
          </form>
        </>
      ) : null}
      {tab === "Documents" ? (
        <DocumentAttachments
          identity={identity}
          entityType="RFP"
          entityId={server.id}
          readOnly={!editable}
        />
      ) : null}
      {tab === "Versions" || tab === "Timeline" ? (
        <div className="space-y-4">
          {server.versions.length ? (
            server.versions.map((version) => (
              <div
                key={version.id}
                className="space-y-3 rounded-xl border bg-white p-6"
              >
                <h2 className="font-semibold">
                  Version {version.versionNumber} · {version.title}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {version.authorName} ·{" "}
                  {new Date(version.createdAt).toLocaleString()}
                </p>
                <p>{version.changeSummary}</p>
                {tab === "Versions" ? (
                  <>
                    <details>
                      <summary className="cursor-pointer font-medium">
                        View content snapshot
                      </summary>
                      <div className="mt-4 space-y-4">
                        {version.sections.map((section) => (
                          <div key={section.key}>
                            <h3 className="font-semibold">{section.title}</h3>
                            <p className="whitespace-pre-wrap">
                              {section.body}
                            </p>
                          </div>
                        ))}
                        <p>
                          Deadline: {version.submissionDeadline ?? "Not set"}
                        </p>
                        {version.criteria.map((criterion, index) => (
                          <p key={index}>
                            {criterion.name}: {criterion.weight}%
                          </p>
                        ))}
                      </div>
                    </details>
                    {editable ? (
                      <Button
                        className={secondaryClass}
                        disabled={busy || dirty || conflict}
                        onClick={() => void restore(version.id)}
                      >
                        Restore as new version
                      </Button>
                    ) : null}
                  </>
                ) : null}
              </div>
            ))
          ) : (
            <p className="rounded-xl border bg-white p-6">
              Version history begins when the draft is saved.
            </p>
          )}
        </div>
      ) : null}
      {tab === "Messages" ? (
        <RecordCommunication entityType="RFP" entityId={record.id} />
      ) : null}
    </>
  );
}
