"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  ErrorNotice,
  Field,
  inputClass,
} from "@/features/identity/ui";

import type { MessageRecipient } from "./model";

const BODY_LIMIT = 10000;

export function MessageComposer({
  path,
  action,
  titleField = false,
  body = "",
  values,
  recipients,
  revision,
  onSaved,
}: {
  path: string;
  action: string;
  titleField?: boolean;
  body?: string;
  values?: { vendorVisible: boolean };
  recipients?: MessageRecipient[];
  revision?: number;
  onSaved: (data: { id: string }) => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<Record<string, unknown> | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const nextBody = String(fields.get("body") ?? "").trim();
    const nextTitle = String(fields.get("title") ?? "").trim();
    const recipientIds = fields.getAll("recipientIds").map(String);
    if (
      !pending.current &&
      recipients &&
      (!recipientIds.length || recipientIds.length > 50)
    ) {
      setError("Choose between one and 50 participants.");
      return;
    }
    if (!pending.current && (!nextBody || (titleField && !nextTitle))) {
      setError(
        titleField ? "Enter a subject and message." : "Enter a message.",
      );
      return;
    }
    pending.current ??=
      revision === undefined
        ? {
            body: nextBody,
            ...(titleField ? { title: nextTitle, ...values } : {}),
            ...(recipients ? { recipientIds } : {}),
            idempotencyKey: crypto.randomUUID(),
          }
        : { body: nextBody, expectedRevision: revision };
    setError("");
    setBusy(true);
    try {
      const { data } = await api<{ id: string }>(
        path,
        pending.current,
        revision === undefined ? "POST" : "PUT",
      );
      pending.current = null;
      setUncertain(false);
      form.reset();
      onSaved(data);
    } catch (failure) {
      const preserve =
        !(failure instanceof ApiRequestError) ||
        failure.status >= 500 ||
        failure.status === 429;
      if (!preserve) pending.current = null;
      setUncertain(preserve);
      setError(
        failure instanceof Error
          ? failure.message
          : "Unable to save the message.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      {error ? <ErrorNotice message={error} /> : null}
      {uncertain ? (
        <p role="status" className="text-sm text-muted-foreground">
          Retry to confirm whether the message was saved.
        </p>
      ) : null}
      <fieldset disabled={busy || uncertain} className="space-y-4">
        {titleField ? (
          <Field label="Subject" id={id + "-title"} required>
            <input
              id={id + "-title"}
              name="title"
              className={inputClass}
              maxLength={255}
              required
            />
          </Field>
        ) : null}
        {recipients ? (
          <fieldset className="space-y-2">
            <legend className="font-medium">Participants</legend>
            <div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border p-3">
              {recipients.map((recipient) => (
                <label
                  key={recipient.id}
                  className="flex items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    name="recipientIds"
                    value={recipient.id}
                    className="size-4"
                  />
                  <span className="break-words">{recipient.name}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              The selected participants and you can see this thread.
            </p>
          </fieldset>
        ) : null}
        <Field label="Message" id={id + "-body"} required>
          <textarea
            id={id + "-body"}
            name="body"
            className={inputClass + " h-auto min-h-28 py-3"}
            rows={4}
            maxLength={BODY_LIMIT}
            required
            defaultValue={body}
          />
        </Field>
      </fieldset>
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : uncertain ? "Retry message" : action}
      </Button>
    </form>
  );
}
