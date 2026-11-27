"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  ErrorNotice,
  Field,
  secondaryClass,
} from "@/features/identity/ui";
import { threadAttachmentUploadSchema } from "@/schemas/communication";

export function AttachmentForm({
  path,
  onSaved,
}: {
  path: string;
  onSaved: () => Promise<unknown>;
}) {
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retrying, setRetrying] = useState(false);
  const reservation = useRef<{ id: string; transferred: boolean }>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!reservation.current?.transferred) {
        const file = new FormData(form).get("file");
        if (!(file instanceof File))
          throw new Error("Choose a PDF, DOCX or XLSX file up to 50 MB.");
        const input = threadAttachmentUploadSchema.safeParse({
          fileName: file.name,
          mimeType: file.type,
          fileSizeBytes: file.size,
        });
        if (!input.success)
          throw new Error(
            "Choose a PDF, DOCX or XLSX file up to 50 MB with a valid filename.",
          );
        const { data } = await api<{
          reservationId: string;
          uploadUrl: string;
        }>(path, input.data);
        reservation.current = { id: data.reservationId, transferred: false };
        const upload = await fetch(data.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type, "x-upsert": "false" },
          body: file,
          signal: AbortSignal.timeout(10 * 60 * 1000),
        });
        if (!upload.ok) throw new Error("The file transfer failed. Try again.");
        reservation.current.transferred = true;
      }
      await api(path + "/complete", { reservationId: reservation.current.id });
      reservation.current = null;
      setRetrying(false);
      form.reset();
      setNotice("File attached.");
      await onSaved();
    } catch (failure) {
      const terminal =
        failure instanceof ApiRequestError &&
        failure.status < 500 &&
        failure.status !== 429;
      const pending = reservation.current;
      if (pending && (!pending.transferred || terminal)) {
        reservation.current = null;
        void api(path + "/cancel", { reservationId: pending.id }).catch(
          () => {},
        );
      }
      setRetrying(Boolean(reservation.current));
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to attach the file.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3 rounded-lg border p-4" onSubmit={submit}>
      <Field label="Attach a file" id={inputId} required>
        <input
          id={inputId}
          name="file"
          type="file"
          accept=".pdf,.docx,.xlsx"
          required={!retrying}
          disabled={busy || retrying}
          className="block w-full text-sm"
        />
      </Field>
      {error ? <ErrorNotice message={error} /> : null}
      {notice ? <p role="status">{notice}</p> : null}
      <Button type="submit" disabled={busy} className={secondaryClass}>
        {busy ? "Attaching…" : retrying ? "Retry attachment" : "Attach file"}
      </Button>
    </form>
  );
}
