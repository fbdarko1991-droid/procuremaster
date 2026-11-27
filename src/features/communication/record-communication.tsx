"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  Empty,
  ErrorNotice,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import { MessageComposer } from "./message-composer";
import { RecordActivity } from "./record-activity";
import {
  communicationPrefix,
  type RecordScope,
  type ThreadList,
} from "./model";
import { ThreadMessages } from "./thread-messages";

export function RecordCommunication({
  entityType,
  entityId,
  vendor,
}: RecordScope) {
  const prefix = communicationPrefix(vendor);
  const path =
    prefix + "/records/" + entityType + "/" + encodeURIComponent(entityId);
  const linkedThread = useSearchParams().get("threadId");
  const cache = useQueryClient();
  const panel = useRef<HTMLElement>(null);
  const [viewChoice, setView] = useState<{
    view: "messages" | "activity";
    link: string | null;
  }>();
  const view = viewChoice?.link === linkedThread ? viewChoice.view : "messages";
  useEffect(() => {
    if (linkedThread) panel.current?.scrollIntoView({ block: "start" });
  }, [linkedThread]);
  const [choice, setChoice] = useState<{ id: string; link: string | null }>();
  const [creating, setCreating] = useState<"internal" | "vendor">();
  const queryKey = ["communication", path, "threads"];
  const query = useQuery({
    queryKey,
    queryFn: async () => (await api<ThreadList>(path + "/threads")).data,
    enabled: view === "messages",
    refetchInterval: 30_000,
  });
  const selected = choice?.link === linkedThread ? choice.id : linkedThread;
  const thread = query.data?.items.find((row) => row.id === selected);
  const eligibleRecipients = query.data?.eligibleRecipients ?? [];
  const canCreateInternal = Boolean(
    query.data?.canCreateInternal && eligibleRecipients.length,
  );
  const canCreate =
    creating === "internal" ? canCreateInternal : query.data?.canCreateVendor;

  const refresh = () => {
    void cache.invalidateQueries({ queryKey });
    void cache.invalidateQueries({
      queryKey: ["communication", path + "/activity"],
    });
  };

  return (
    <section
      id="record-communication"
      ref={panel}
      className="scroll-mt-8 space-y-4 rounded-xl border bg-white p-4 sm:p-6"
      aria-label="Record communication"
      tabIndex={-1}
    >
      <div className="flex flex-wrap gap-2" aria-label="Communication view">
        <Button
          type="button"
          aria-pressed={view === "messages"}
          className={view === "messages" ? "" : secondaryClass}
          onClick={() => setView({ view: "messages", link: linkedThread })}
        >
          Threads
        </Button>
        <Button
          type="button"
          aria-pressed={view === "activity"}
          className={view === "activity" ? "" : secondaryClass}
          onClick={() => setView({ view: "activity", link: linkedThread })}
        >
          Activity
        </Button>
      </div>
      {view === "activity" ? (
        <div className="space-y-4">
          {!vendor ? (
            <Link
              className="inline-block text-sm font-medium underline"
              href="/activity"
            >
              View workspace activity
            </Link>
          ) : null}
          <RecordActivity path={path + "/activity"} />
        </div>
      ) : query.isPending ? (
        <Skeleton />
      ) : query.isError ? (
        <ErrorNotice
          message={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div className="min-w-0 space-y-4">
            {canCreateInternal || query.data.canCreateVendor ? (
              <div className="flex flex-wrap gap-2">
                {canCreateInternal ? (
                  <Button
                    type="button"
                    className={secondaryClass}
                    onClick={() => setCreating("internal")}
                  >
                    New internal thread
                  </Button>
                ) : null}
                {query.data.canCreateVendor ? (
                  <Button
                    type="button"
                    className={secondaryClass}
                    onClick={() => setCreating("vendor")}
                  >
                    {vendor ? "New thread" : "New vendor thread"}
                  </Button>
                ) : null}
              </div>
            ) : null}

            {query.data.items.length ? (
              <ul className="divide-y overflow-hidden rounded-lg border">
                {query.data.items.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      aria-pressed={row.id === thread?.id && !creating}
                      onClick={() => {
                        setChoice({ id: row.id, link: linkedThread });
                        setCreating(undefined);
                      }}
                      className={
                        "block w-full min-w-0 px-4 py-3 text-left hover:bg-muted " +
                        (row.id === thread?.id && !creating
                          ? "bg-primary/20"
                          : "")
                      }
                    >
                      <span className="block break-words font-semibold">
                        {row.title}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {row.vendorVisible ? "Shared with vendor" : "Internal"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty
                title="No threads yet"
                description="Messages for this record appear here."
              />
            )}
          </div>

          {creating && canCreate ? (
            <section className="space-y-4 rounded-lg border p-4 sm:p-6">
              <header className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold">
                  {creating === "internal"
                    ? "New internal thread"
                    : vendor
                      ? "New thread"
                      : "New vendor thread"}
                </h3>
                <Button
                  type="button"
                  className={secondaryClass}
                  onClick={() => setCreating(undefined)}
                >
                  Cancel
                </Button>
              </header>
              <MessageComposer
                key={creating}
                path={path + "/threads"}
                values={{ vendorVisible: creating === "vendor" }}
                recipients={
                  creating === "internal" ? eligibleRecipients : undefined
                }
                titleField
                action="Start thread"
                onSaved={(row) => {
                  setChoice({ id: row.id, link: linkedThread });
                  setCreating(undefined);
                  refresh();
                }}
              />
            </section>
          ) : thread ? (
            <ThreadMessages
              key={thread.id}
              thread={thread}
              prefix={prefix}
              onChanged={refresh}
            />
          ) : (
            <p className="rounded-lg border p-4 text-sm text-muted-foreground">
              {selected
                ? "This thread is unavailable on this record."
                : "Select a thread to view its messages."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
