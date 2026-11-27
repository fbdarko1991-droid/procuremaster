"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  api,
  ApiRequestError,
  Empty,
  ErrorNotice,
  secondaryClass,
  Skeleton,
} from "@/features/identity/ui";
import type { ActivityPage, GlobalActivityPage } from "./model";

export function RecordActivity({
  path,
  global = false,
}: {
  path: string;
  global?: boolean;
}) {
  const query = useInfiniteQuery({
    queryKey: ["communication", path],
    queryFn: async ({ pageParam }) =>
      (
        await api<ActivityPage | GlobalActivityPage>(
          path + (pageParam ? "?before=" + encodeURIComponent(pageParam) : ""),
        )
      ).data,
    initialPageParam: "",
    getNextPageParam: (page) =>
      page.hasMore ? (page.nextCursor ?? undefined) : undefined,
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
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-4">
      {items.length ? (
        <ol className="divide-y rounded-lg border px-4">
          {items.map((event) => (
            <li key={event.id} className="min-w-0 space-y-1 py-4">
              <p className="break-words font-semibold">{event.title}</p>
              <p className="whitespace-pre-wrap break-words text-sm">
                {event.description}
              </p>
              <p className="text-xs text-muted-foreground">
                {event.actorName} ·{" "}
                <time dateTime={event.createdAt}>
                  {new Date(event.createdAt).toLocaleString()}
                </time>
              </p>
              {"href" in event &&
              typeof event.href === "string" &&
              event.href.startsWith("/") &&
              !event.href.startsWith("//") ? (
                <Link
                  className="inline-block text-sm font-medium underline"
                  href={event.href}
                  aria-label={"Open related record: " + event.title}
                >
                  Open related record
                </Link>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <Empty
          title="No activity yet"
          description={
            global
              ? "Events you can access across the workspace appear here."
              : "Events you can access for this record appear here."
          }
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
          {query.isFetchingNextPage ? "Loading…" : "Load older activity"}
        </Button>
      ) : null}
    </div>
  );
}
