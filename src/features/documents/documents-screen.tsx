"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDropzone } from "react-dropzone";
import { FileText, Upload, Download, History, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  api,
  ErrorNotice,
  Skeleton,
  PageHeader,
  Panel,
  secondaryClass,
  inputClass,
  ApiRequestError,
} from "@/features/identity/ui";
import { DocumentsTable } from "@/features/documents/documents-table";
import { DocumentPreview } from "@/features/documents/preview-document";
import type { Identity } from "@/types/identity";
import type { DocumentSummary, DocumentVersion } from "@/types/documents";
import { documentUploadSchema, DOCUMENT_MAX_BYTES } from "@/schemas/documents";

function size(bytes: number) {
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
function date(value: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
function contentUrl(
  documentId: string,
  versionId?: string,
  download = false,
  apiPrefix = "documents",
) {
  const query = new URLSearchParams({
    disposition: download ? "download" : "view",
  });
  if (versionId) query.set("versionId", versionId);
  return `/api/v1/${apiPrefix}/${documentId}/content?${query}`;
}

export function DocumentsScreen({
  identity,
  entityType = "WORKSPACE",
  entityId,
  readOnly = false,
  apiPrefix = "documents",
  capabilities,
  title,
  description,
  versionsEnabled = true,
  submittedVersionId,
  uploadRole,
  documentRole,
  documentType,
  allowedMimeTypes,
}: {
  identity?: Identity;
  entityType?:
    | "WORKSPACE"
    | "PROCUREMENT_REQUEST"
    | "RFP"
    | "COMPLIANCE_DOCUMENT"
    | "PROPOSAL"
    | "MESSAGE_ATTACHMENT"
    | "CONTRACT"
    | "PURCHASE_ORDER"
    | "INVOICE";
  documentType?:
    | "CONTRACT_DOCUMENT"
    | "SIGNED_CONTRACT"
    | "AMENDMENT_DOCUMENT"
    | "PO_DOCUMENT"
    | "PO_ATTACHMENT"
    | "INVOICE_DOCUMENT";
  allowedMimeTypes?: string[];
  entityId?: string;
  readOnly?: boolean;
  apiPrefix?: string;
  capabilities?: { upload: boolean; version: boolean; download: boolean };
  title?: string;
  description?: string;
  versionsEnabled?: boolean;
  submittedVersionId?: string;
  uploadRole?: "PROPOSAL" | "PRICING" | "TECHNICAL" | "SUPPORTING";
  documentRole?: "PROPOSAL" | "PRICING" | "TECHNICAL" | "SUPPORTING";
}) {
  const [page, setPage] = useState(1),
    [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DocumentSummary | null>(null);
  const [versionId, setVersionId] = useState<string>();
  const [upload, setUpload] = useState<{ document?: DocumentSummary } | null>(
    null,
  );
  const cache = useQueryClient();
  const can = (permission: string) =>
    capabilities
      ? permission === "documents.upload"
        ? !readOnly && capabilities.upload
        : permission === "documents.version"
          ? !readOnly && capabilities.version
          : capabilities.download
      : entityType === "WORKSPACE"
        ? !!identity?.permissions.includes(permission)
        : permission === "documents.upload" ||
            permission === "documents.version"
          ? !readOnly &&
            !!identity?.permissions.includes(
              entityType === "RFP" ? "rfps.manage" : "procurements.edit_own",
            )
          : true;
  const query = useQuery({
    queryKey: [
      "documents",
      apiPrefix,
      entityType,
      entityId,
      page,
      search,
      submittedVersionId,
      documentRole,
    ],
    queryFn: () =>
      api<DocumentSummary[]>(
        `${apiPrefix}?${new URLSearchParams({ page: String(page), search, ...(submittedVersionId ? { versionId: submittedVersionId } : {}), ...(documentRole ? { role: documentRole } : {}), ...(apiPrefix === "documents" ? { entityType, ...(entityId ? { entityId } : {}) } : {}) })}`,
      ),
  });
  const versions = useQuery({
    queryKey: ["document-versions", apiPrefix, selected?.id],
    queryFn: () =>
      api<DocumentVersion[]>(`${apiPrefix}/${selected!.id}/versions`),
    enabled: !!selected && versionsEnabled,
  });
  const current =
    !versionsEnabled && selected
      ? { ...selected, documentId: selected.id, id: selected.versionId ?? "" }
      : (versions.data?.data.find((version) => version.id === versionId) ??
        versions.data?.data[0]);
  const total = query.data?.meta?.totalRecords ?? 0;
  const pages = Math.max(1, query.data?.meta?.totalPages ?? 1);
  return (
    <>
      <PageHeader
        title={
          title ?? (entityType === "WORKSPACE" ? "Documents" : "Attachments")
        }
        description={
          description ??
          (entityType === "WORKSPACE"
            ? "Secure company documents, with every version retained."
            : "Files follow this record’s access permissions. Every version is retained.")
        }
        metadata={`${total} document${total === 1 ? "" : "s"}`}
      >
        {can("documents.upload") ? (
          <Button onClick={() => setUpload({})}>
            <Upload className="size-4" />
            Upload document
          </Button>
        ) : null}
      </PageHeader>
      <div className="mb-6 max-w-md">
        <label htmlFor="document-search" className="sr-only">
          Search documents
        </label>
        <div className="relative">
          <Search
            className="absolute left-4 top-4 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="document-search"
            className={`${inputClass} pl-12`}
            placeholder="Search by name or document code"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      {query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-white">
          {!query.data.data.length ? (
            <div className="space-y-4 p-12 text-center">
              <FileText
                className="mx-auto size-8 text-muted-foreground"
                aria-hidden="true"
              />
              <h2 className="text-lg font-semibold">
                {search ? "No matching documents" : "No documents yet"}
              </h2>
              <p className="text-muted-foreground">
                {search
                  ? "Try another filename or document code."
                  : "Upload your first company document to get started."}
              </p>
            </div>
          ) : (
            <DocumentsTable
              documents={query.data.data}
              onSelect={(document) => {
                setSelected(document);
                setVersionId(undefined);
              }}
            />
          )}
          <div className="flex items-center justify-between gap-4 border-t px-6 py-4">
            <p className="text-xs text-muted-foreground">
              Page {page} of {pages}
            </p>
            <div className="flex gap-3">
              <Button
                className={secondaryClass}
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </Button>
              <Button
                className={secondaryClass}
                disabled={page >= pages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
      {selected && !upload ? (
        <Panel title={selected.fileName} onClose={() => setSelected(null)}>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <span className="mr-auto text-xs text-muted-foreground">
              {selected.code} · Company document
            </span>
            {can("documents.version") ? (
              <Button
                className={secondaryClass}
                onClick={() => setUpload({ document: selected })}
              >
                <Upload className="size-4" />
                New version
              </Button>
            ) : null}
            {can("documents.download") ? (
              <a
                className="inline-flex h-12 items-center gap-2 rounded-lg border bg-white px-4 font-medium"
                href={contentUrl(
                  selected.id,
                  current?.id || undefined,
                  true,
                  apiPrefix,
                )}
                download
              >
                <Download className="size-4" />
                Download
              </a>
            ) : null}
          </div>
          {versionsEnabled && versions.isPending ? (
            <Skeleton />
          ) : versionsEnabled && versions.isError ? (
            <ErrorNotice
              message={versions.error.message}
              retry={() => void versions.refetch()}
            />
          ) : current ? (
            <>
              <DocumentPreview
                key={current.id}
                url={contentUrl(
                  selected.id,
                  current.id || undefined,
                  false,
                  apiPrefix,
                )}
                mimeType={current.mimeType}
                fileName={current.fileName}
              />
              {versionsEnabled ? (
                <section
                  className="mt-8"
                  aria-labelledby="version-history-title"
                >
                  <h3
                    id="version-history-title"
                    className="mb-4 flex items-center gap-2 font-semibold"
                  >
                    <History className="size-4" />
                    Version history
                  </h3>
                  <ol className="space-y-3">
                    {versions.data?.data.map((version, index) => (
                      <li key={version.id}>
                        <button
                          aria-pressed={current.id === version.id}
                          className={`flex w-full items-center justify-between gap-4 rounded-lg border p-4 text-left ${current.id === version.id ? "border-foreground bg-primary/10" : "bg-white hover:bg-muted"}`}
                          onClick={() => setVersionId(version.id)}
                        >
                          <span>
                            <span className="font-medium">
                              Version {version.versionNumber}
                              {index === 0 ? " · Latest" : ""}
                            </span>
                            <span className="mt-1 block break-all text-xs text-muted-foreground">
                              {version.fileName}
                            </span>
                          </span>
                          <span className="shrink-0 text-right text-xs text-muted-foreground">
                            {date(version.uploadedAt)}
                            <br />
                            {size(version.fileSizeBytes)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </>
          ) : (
            <ErrorNotice message="No document versions are available." />
          )}
        </Panel>
      ) : null}
      {upload ? (
        <UploadModal
          entityType={entityType}
          entityId={entityId}
          apiPrefix={apiPrefix}
          uploadRole={uploadRole}
          documentType={documentType}
          allowedMimeTypes={allowedMimeTypes}
          document={upload.document}
          onClose={() => setUpload(null)}
          onSaved={async (document) => {
            await cache.invalidateQueries({ queryKey: ["documents"] });
            await cache.invalidateQueries({
              queryKey: ["document-versions", apiPrefix, document.id],
            });
            setSelected(document);
            setVersionId(undefined);
            setUpload(null);
          }}
        />
      ) : null}
    </>
  );
}

function UploadModal({
  document,
  entityType,
  entityId,
  apiPrefix,
  uploadRole,
  documentType,
  allowedMimeTypes,
  onClose,
  onSaved,
}: {
  document?: DocumentSummary;
  entityType:
    | "WORKSPACE"
    | "PROCUREMENT_REQUEST"
    | "RFP"
    | "COMPLIANCE_DOCUMENT"
    | "PROPOSAL"
    | "MESSAGE_ATTACHMENT"
    | "CONTRACT"
    | "PURCHASE_ORDER"
    | "INVOICE";
  entityId?: string;
  apiPrefix: string;
  uploadRole?: "PROPOSAL" | "PRICING" | "TECHNICAL" | "SUPPORTING";
  documentType?:
    | "CONTRACT_DOCUMENT"
    | "SIGNED_CONTRACT"
    | "AMENDMENT_DOCUMENT"
    | "PO_DOCUMENT"
    | "PO_ATTACHMENT"
    | "INVOICE_DOCUMENT";
  allowedMimeTypes?: string[];
  onClose: () => void;
  onSaved: (document: DocumentSummary) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null),
    [error, setError] = useState("");
  const [pending, setPending] = useState(false),
    [progress, setProgress] = useState(0),
    [phase, setPhase] = useState("");
  const request = useRef<XMLHttpRequest | null>(null);
  const reservation = useRef<{ id: string; transferred: boolean } | null>(null);
  const [retrySave, setRetrySave] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current?.abort();
    };
  }, []);
  const dropzone = useDropzone({
    multiple: false,
    maxSize: DOCUMENT_MAX_BYTES,
    disabled: pending || retrySave,
    accept: Object.fromEntries(
      Object.entries({
        "application/pdf": [".pdf"],
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
          [".docx"],
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
          ".xlsx",
        ],
        ...(apiPrefix === "documents"
          ? { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"] }
          : {}),
      }).filter(
        ([mime]) => !allowedMimeTypes || allowedMimeTypes.includes(mime),
      ),
    ),
    onDrop: (accepted, rejected) => {
      setError(
        rejected.length
          ? "Choose one PDF, DOCX, XLSX, PNG or JPEG file up to 50 MB."
          : "",
      );
      if (accepted[0]) setFile(accepted[0]);
    },
  });
  const close = () => {
    if (!pending) {
      if (reservation.current)
        void api(`${apiPrefix}/uploads/cancel`, {
          reservationId: reservation.current.id,
        }).catch(() => undefined);
      onClose();
    }
  };
  async function submit() {
    if (!file) return;
    setPending(true);
    setError("");
    setProgress(0);
    setPhase("Preparing upload…");
    try {
      const input = documentUploadSchema.safeParse({
        fileName: file.name,
        mimeType: file.type,
        fileSizeBytes: file.size,
        ...(document ? { documentId: document.id } : {}),
        ...(apiPrefix === "documents"
          ? { entityType, ...(entityId ? { entityId } : {}) }
          : {}),
      });
      if (!input.success)
        throw new Error(
          "Choose a supported file up to 50 MB with a valid filename.",
        );
      if (allowedMimeTypes && !allowedMimeTypes.includes(input.data.mimeType))
        throw new Error("Choose a supported file format for this record.");
      if (!reservation.current?.transferred) {
        const reserved = await api<{
          reservationId: string;
          uploadUrl: string;
        }>(
          apiPrefix === "documents"
            ? `${apiPrefix}/uploads`
            : `${apiPrefix}/uploads/reserve`,
          {
            ...input.data,
            ...(uploadRole ? { role: uploadRole } : {}),
            ...(documentType ? { documentType } : {}),
          },
        );
        reservation.current = {
          id: reserved.data.reservationId,
          transferred: false,
        };
        setPhase("Uploading…");
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          request.current = xhr;
          xhr.open("PUT", reserved.data.uploadUrl);
          xhr.setRequestHeader("Content-Type", file.type);
          xhr.setRequestHeader("x-upsert", "false");
          xhr.timeout = 10 * 60 * 1000;
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && mounted.current)
              setProgress(Math.round((event.loaded / event.total) * 100));
          };
          xhr.onload = () =>
            xhr.status >= 200 && xhr.status < 300
              ? resolve()
              : reject(new Error("The file transfer failed. Please retry."));
          xhr.onerror = () =>
            reject(new Error("Connection interrupted. Please retry."));
          xhr.ontimeout = () =>
            reject(new Error("The upload timed out. Please retry."));
          xhr.onabort = () => reject(new Error("Upload cancelled."));
          xhr.send(file);
        });
        reservation.current.transferred = true;
      }
      setProgress(100);
      setPhase("Validating file…");
      const saved = await api<DocumentSummary>(
        `${apiPrefix}/uploads/complete`,
        {
          reservationId: reservation.current.id,
        },
      );
      reservation.current = null;
      if (mounted.current) await onSaved(saved.data);
    } catch (reason) {
      const terminal =
        reason instanceof ApiRequestError &&
        reason.status < 500 &&
        reason.status !== 429;
      // Lost publication responses must retry the same reservation; a new one could duplicate a committed version.
      if (
        reservation.current &&
        (!reservation.current.transferred || terminal)
      ) {
        await api(`${apiPrefix}/uploads/cancel`, {
          reservationId: reservation.current.id,
        }).catch(() => undefined);
        reservation.current = null;
      }
      setRetrySave(!!reservation.current?.transferred);
      if (mounted.current)
        setError(
          reason instanceof Error
            ? reason.message
            : "Unable to upload. Please try again.",
        );
    } finally {
      if (mounted.current) setPending(false);
    }
  }
  return (
    <Panel
      title={document ? "Upload new version" : "Upload document"}
      onClose={close}
    >
      <p className="mb-6 text-muted-foreground">
        {document
          ? `Previous versions of ${document.fileName} will remain available.`
          : "Company documents are available to people with document access."}
      </p>
      <div
        {...dropzone.getRootProps()}
        className={`rounded-xl border-2 border-dashed p-12 text-center outline-none focus-visible:ring-2 focus-visible:ring-primary ${dropzone.isDragActive ? "border-foreground bg-primary/10" : "border-border bg-muted/30"}`}
      >
        <input
          {...dropzone.getInputProps({ "aria-label": "Choose document" })}
        />
        <Upload
          className="mx-auto mb-4 size-8 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="font-medium">Drop a file here, or click to browse</p>
        <p className="mt-2 text-xs text-muted-foreground">
          PDF, DOCX, XLSX, PNG or JPEG · Maximum 50 MB
        </p>
      </div>
      {file ? (
        <div className="mt-6 flex items-center justify-between gap-4 rounded-lg border p-4">
          <div className="min-w-0">
            <p className="break-all font-medium">{file.name}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {size(file.size)}
            </p>
          </div>
          <Button
            disabled={pending || retrySave}
            className={`${secondaryClass} px-4`}
            aria-label="Remove selected file"
            onClick={() => setFile(null)}
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : null}
      {pending ? (
        <div className="mt-6 space-y-2" role="status" aria-live="polite">
          <p className="text-sm">
            {phase} {phase === "Uploading…" ? `${progress}%` : ""}
          </p>
          <progress
            className="h-2 w-full accent-primary"
            value={progress}
            max={100}
            aria-label="Upload progress"
          />
        </div>
      ) : null}
      {error ? (
        <div className="mt-6">
          <ErrorNotice message={error} />
        </div>
      ) : null}
      <div className="mt-8 flex justify-end gap-3">
        <Button className={secondaryClass} onClick={close} disabled={pending}>
          Cancel
        </Button>
        <Button disabled={!file || pending} onClick={() => void submit()}>
          {pending ? "Saving…" : retrySave ? "Retry save" : "Upload and save"}
        </Button>
      </div>
    </Panel>
  );
}
