"use client";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, ErrorNotice, PageHeader, Skeleton } from "@/features/identity/ui";
import {
  ActionForm,
  Fact,
  Facts,
  Status,
  surface,
  Tabs,
  Timeline,
} from "@/features/operations/ui";
import { ResultCard } from "./ai-result";
import { DocumentPreview } from "@/features/documents/preview-document";
import type { Identity } from "@/types/identity";
import type { AiJobDetail } from "@/types/intelligence";
export function AiJobScreen({
  id,
  identity,
}: {
  id: string;
  identity: Identity;
}) {
  const query = useQuery({
    queryKey: ["ai", "job", id],
    queryFn: () => api<AiJobDetail>(`ai/jobs/${id}`),
    refetchInterval: (q) =>
      ["QUEUED", "PROCESSING"].includes(q.state.data?.data.status ?? "")
        ? 5000
        : false,
  });
  const [tab, setTab] = useState("Results"),
    [source, setSource] = useState("");
  if (query.isPending) return <Skeleton />;
  if (query.isError)
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const j = query.data.data,
    manage = identity.permissions.includes("ai.manage"),
    review = identity.permissions.includes("ai.review"),
    document = j.documents.find((d) => d.versionId === source);
  return (
    <>
      <PageHeader
        title={`${j.code} · ${j.jobType.replaceAll("_", " ")}`}
        description={j.entityLabel}
        metadata={`Attempt ${j.attemptCount} · ${new Date(j.createdAt).toLocaleString()}`}
      >
        <Status value={j.status} />
      </PageHeader>
      <Link href="/ai" className="mb-6 inline-block underline">
        Back to processing queue
      </Link>
      {j.failureReason ? (
        <div className="mb-6">
          <ErrorNotice message={j.failureReason} />
          <p className="mt-4">
            Review the failure and retry when its cause has been resolved.
            Manual approval preparation remains available.
          </p>
          <Link className="underline" href="/approvals/new">
            Prepare manual recommendation
          </Link>
        </div>
      ) : null}
      <section className={`${surface} mb-6`}>
        <Facts>
          <Fact name="Processing started">{j.startedAt}</Fact>
          <Fact name="Processing completed">{j.completedAt}</Fact>
          <Fact name="Pinned proposal version">
            {j.proposalVersionId ?? "Not a proposal job"}
          </Fact>
          <Fact name="Retained output versions">{j.results.length}</Fact>
        </Facts>
        {manage ? (
          <div className="grid gap-6 lg:grid-cols-2">
            {j.status === "QUEUED" ? (
              <ActionForm
                key={`process:${j.revision}`}
                title="Process queued job"
                path={`ai/jobs/${id}/process`}
              >
                <p>
                  Run this queued job using its configured provider. Processing
                  failures remain recorded.
                </p>
              </ActionForm>
            ) : null}
            {j.status === "FAILED" || j.status === "CANCELLED" ? (
              <ActionForm
                key={`retry:${j.revision}`}
                title="Retry job"
                path={`ai/jobs/${id}/retry`}
                base={{ expectedRevision: j.revision }}
                idempotent
              >
                <p>
                  A new attempt retains the original source versions and earlier
                  outputs.
                </p>
              </ActionForm>
            ) : null}
            {j.status === "QUEUED" || j.status === "PROCESSING" ? (
              <ActionForm
                key={`cancel:${j.revision}`}
                title="Cancel job"
                path={`ai/jobs/${id}/cancel`}
                base={{ expectedRevision: j.revision }}
                fields={[
                  {
                    name: "reason",
                    label: "Cancellation reason",
                    required: true,
                    type: "textarea",
                  },
                ]}
              />
            ) : null}
          </div>
        ) : null}
      </section>
      <Tabs
        tabs={["Results", "Source documents", "Execution attempts", "Timeline"]}
        active={tab}
        onChange={setTab}
      />
      {tab === "Results" ? (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <section className="space-y-6">
            {j.results.length ? (
              [...j.results]
                .sort((a, b) => b.version - a.version)
                .map((r) => (
                  <ResultCard
                    key={`${r.id}:${r.revision}`}
                    result={r}
                    job={j}
                    canReview={review}
                  />
                ))
            ) : (
              <section className={surface}>
                <h2 className="text-lg font-semibold">No output available</h2>
                <p>
                  {j.status === "PROCESSING"
                    ? "The job is processing its pinned evidence. Results appear only after a verified completion."
                    : j.status === "QUEUED"
                      ? "The job is queued. No analysis result has been produced."
                      : "No completed output was recorded for this attempt."}
                </p>
              </section>
            )}
          </section>
          <aside className="space-y-6 rounded-xl border bg-ai-accent/10 p-6">
            <h2 className="text-lg font-semibold">Review guidance</h2>
            <p>
              Compare extracted values and findings with their exact source
              versions. Confidence is advisory.
            </p>
            <p>
              Office citations can be mechanically verified. PDF page and quote
              claims remain model-reported until reviewed.
            </p>
            <p>
              Accepted extraction can be used downstream. A reasoned correction
              retains the original and marks dependent analysis stale.
            </p>
          </aside>
        </div>
      ) : null}
      {tab === "Source documents" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Pinned source documents</h2>
          {j.documents.length ? (
            <>
              <label className="block font-medium" htmlFor="ai-source-version">
                Preview document version
              </label>
              <select
                id="ai-source-version"
                className="h-12 w-full rounded-lg border bg-white px-4"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">Choose pinned document</option>
                {j.documents.map((d) => (
                  <option key={`${d.id}:${d.versionId}`} value={d.versionId}>
                    {d.fileName}
                  </option>
                ))}
              </select>
              {document ? (
                <DocumentPreview
                  url={`/api/v1/ai/jobs/${id}/documents/${document.id}/content?${new URLSearchParams({ versionId: document.versionId })}`}
                  mimeType={document.mimeType}
                  fileName={document.fileName}
                />
              ) : null}
            </>
          ) : (
            <p>No source documents were pinned for this job.</p>
          )}
        </section>
      ) : null}
      {tab === "Execution attempts" ? (
        <section className={surface}>
          <h2 className="text-xl font-semibold">Retained execution attempts</h2>
          {j.executions.map((e) => (
            <article key={e.id} className="space-y-2 rounded-lg border p-4">
              <h3 className="font-semibold">
                Attempt {e.number} · {e.modelName}
              </h3>
              <Status value={e.status} />
              <p>
                Started {new Date(e.startedAt).toLocaleString()} ·{" "}
                {e.completedAt
                  ? `Completed ${new Date(e.completedAt).toLocaleString()}`
                  : "Not completed"}
              </p>
              {e.failureReason ? <p role="alert">{e.failureReason}</p> : null}
            </article>
          ))}
        </section>
      ) : null}
      {tab === "Timeline" ? <Timeline items={j.history} /> : null}
    </>
  );
}
