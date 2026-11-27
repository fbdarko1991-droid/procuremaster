"use client";

import { useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  Empty,
  ErrorNotice,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import { AttachmentForm } from "./attachment-form";
import { MessageComposer } from "./message-composer";
import type { MessagePage, ThreadSummary } from "./model";

export function ThreadMessages({
  thread,
  prefix,
  onChanged,
}: {
  thread: ThreadSummary;
  prefix: string;
  onChanged: () => void;
}) {
  const path = prefix + "/threads/" + thread.id;
  const cache = useQueryClient();
  const [editing, setEditing] = useState<string>();
  const [attaching, setAttaching] = useState<string>();
  const queryKey = ["communication", path, "messages"];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }) =>
      (
        await api<MessagePage>(
          path +
            "/messages" +
            (pageParam ? "?before=" + encodeURIComponent(pageParam) : ""),
        )
      ).data,
    initialPageParam: "",
    getNextPageParam: (page) =>
      page.hasMore ? (page.nextCursor ?? undefined) : undefined,
    refetchInterval: 30_000,
  });

  const refresh = () => cache.invalidateQueries({ queryKey });
  const markRead = useMutation({
    mutationFn: (messageIds: string[]) => api(path + "/read", { messageIds }),
    onSuccess: refresh,
  });

  if (query.isPending) return <Skeleton />;
  const accessLost =
    query.error instanceof ApiRequestError &&
    [401, 403, 404].includes(query.error.status);
  if (query.isError && (!query.data || accessLost))
    return (
      <ErrorNotice
        message={query.error.message}
        retry={() => void query.refetch()}
      />
    );
  const messages = query.data?.pages.flatMap((page) => page.items) ?? [];
  const canReply = query.data?.pages[0]?.canReply ?? false;
  const unread = messages.filter(
    (message) => !message.isMine && !message.readAt,
  );
  const changed = () => {
    void refresh();
    onChanged();
  };

  return (
    <section className="min-w-0 space-y-4 rounded-lg border p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-semibold">{thread.title}</h3>
          <p className="text-sm text-muted-foreground">
            {thread.vendorVisible
              ? "Shared with vendor"
              : "Internal discussion"}
          </p>
        </div>
        {unread.length ? (
          <Button
            type="button"
            className={secondaryClass}
            disabled={markRead.isPending}
            onClick={() =>
              markRead.mutate(unread.slice(0, 100).map((message) => message.id))
            }
          >
            {markRead.isPending ? "Marking…" : "Mark visible messages read"}
          </Button>
        ) : null}
      </header>

      {markRead.isError ? (
        <ErrorNotice message={markRead.error.message} />
      ) : null}
      {canReply ? (
        <MessageComposer
          path={path + "/messages"}
          action="Send reply"
          onSaved={changed}
        />
      ) : null}
      {messages.length ? (
        <ol className="divide-y border-t">
          {messages.map((message) => {
            const messagePath = path + "/messages/" + message.id;
            const attachmentPath = messagePath + "/attachments";
            const canManage = message.isMine && canReply;
            return (
              <li key={message.id} className="min-w-0 space-y-3 py-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="font-semibold">{message.senderName}</p>
                  <time
                    className="text-xs text-muted-foreground"
                    dateTime={message.createdAt}
                  >
                    {new Date(message.createdAt).toLocaleString()}
                  </time>
                  {message.revision > 1 ? (
                    <span className="text-xs text-muted-foreground">
                      Edited
                    </span>
                  ) : null}
                  {!message.isMine && !message.readAt ? (
                    <span className="rounded-full bg-primary/20 px-2 py-0.5 text-xs">
                      Unread
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {message.isMine
                        ? message.recipientReadAt
                          ? "Read by a participant"
                          : "Sent"
                        : "Read"}
                    </span>
                  )}
                </div>
                {editing === message.id ? (
                  <MessageComposer
                    path={messagePath}
                    action="Save edit"
                    body={message.body}
                    revision={message.revision}
                    onSaved={() => {
                      setEditing(undefined);
                      changed();
                    }}
                  />
                ) : (
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {message.body}
                  </p>
                )}
                {message.attachments.length ? (
                  <ul aria-label="Attachments" className="space-y-1">
                    {message.attachments.map((file) => (
                      <li key={file.id}>
                        <a
                          className="break-words text-sm underline"
                          href={
                            "/api/v1/" +
                            attachmentPath +
                            "/" +
                            file.id +
                            "/content?disposition=download"
                          }
                        >
                          {file.fileName}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {canManage ? (
                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      className={secondaryClass}
                      onClick={() =>
                        setEditing(
                          editing === message.id ? undefined : message.id,
                        )
                      }
                    >
                      {editing === message.id ? "Cancel edit" : "Edit message"}
                    </Button>
                    <Button
                      type="button"
                      className={secondaryClass}
                      onClick={() =>
                        setAttaching(
                          attaching === message.id ? undefined : message.id,
                        )
                      }
                    >
                      {attaching === message.id
                        ? "Close attachment form"
                        : "Add attachment"}
                    </Button>
                  </div>
                ) : null}
                {canManage && attaching === message.id ? (
                  <AttachmentForm path={attachmentPath} onSaved={refresh} />
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <Empty
          title="No messages yet"
          description="Messages in this thread will appear here."
        />
      )}
      {query.isFetchNextPageError ? (
        <ErrorNotice message={query.error.message} />
      ) : null}
      {query.hasNextPage ? (
        <Button
          type="button"
          className={secondaryClass}
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Loading…" : "Load older messages"}
        </Button>
      ) : null}
    </section>
  );
}
