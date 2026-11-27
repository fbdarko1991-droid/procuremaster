"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import type { Identity } from "@/types/identity";
import type { ProcurementDashboard as DashboardData } from "@/types/procurement";
import { Button } from "@/components/ui/button";
import { useNotificationCount } from "./notification-bell";
import { ApprovalDashboard } from "@/features/approvals/approval-dashboard";
import { ExecutiveReporting } from "@/features/reporting/executive-reporting";
import {
  api,
  PageHeader,
  ErrorNotice,
  Empty,
  Skeleton,
} from "@/features/identity/ui";
export function ProcurementDashboard({ identity }: { identity: Identity }) {
  const canReadRequests = identity.permissions.some((p) =>
    ["procurements.read_own", "procurements.read_all"].includes(p),
  );
  const unread = useNotificationCount(
    identity.user.id,
    false,
    identity.permissions.includes("notifications.read"),
  );
  const q = useQuery({
    queryKey: ["procurement-dashboard", identity.user.id],
    queryFn: () => api<DashboardData>("procurement-dashboard"),
  });
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          canReadRequests
            ? "Keep your procurement requests and sourcing work moving."
            : "Stay informed about workspace updates addressed to you."
        }
        metadata={
          canReadRequests
            ? "Your authorized procurement activity"
            : "Your workspace activity"
        }
      >
        {identity.permissions.includes("procurements.create") ? (
          <Link href="/procurements/new">
            <Button>Create procurement request</Button>
          </Link>
        ) : canReadRequests ? (
          <Link href="/procurements">
            <Button>Review procurement requests</Button>
          </Link>
        ) : (
          <Link href="/notifications">
            <Button>View notifications</Button>
          </Link>
        )}
      </PageHeader>
      {identity.permissions.includes("reports.read") ? (
        <ExecutiveReporting userId={identity.user.id} />
      ) : null}
      {identity.permissions.includes("approvals.read") ? (
        <ApprovalDashboard />
      ) : null}
      {q.isPending ? (
        <Skeleton />
      ) : q.isError ? (
        <ErrorNotice message={q.error.message} retry={() => void q.refetch()} />
      ) : (
        <>
          <div className="mb-8 grid gap-6 md:grid-cols-4">
            {[
              {
                title: "Submitted requests",
                value:
                  (q.data.data.requestCounts.SUBMITTED ?? 0) +
                  (q.data.data.requestCounts.UNDER_REVIEW ?? 0),
                href: "/procurements?status=SUBMITTED",
              },
              {
                title: "Clarification required",
                value: q.data.data.requestCounts.CLARIFICATION_REQUIRED ?? 0,
                href: "/procurements?status=CLARIFICATION_REQUIRED",
              },
              {
                title: "Approved requests",
                value: q.data.data.requestCounts.APPROVED ?? 0,
                href: "/procurements?status=APPROVED",
              },
              {
                title: "Unread notifications",
                value:
                  unread.data?.data.unread ?? q.data.data.unreadNotifications,
                href: "/notifications",
              },
            ]
              .filter(
                (card) => canReadRequests || card.href === "/notifications",
              )
              .map((card) => (
                <div
                  key={card.title}
                  className="space-y-4 rounded-xl border bg-white p-6"
                >
                  <h2 className="font-medium">{card.title}</h2>
                  <p className="text-3xl font-bold">{card.value}</p>
                  <Link className="text-sm underline" href={card.href}>
                    View records
                  </Link>
                </div>
              ))}
          </div>
          {canReadRequests ? (
            <section className="mb-8 rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-2xl font-semibold">Recent requests</h2>
              {q.data.data.recentRequests.length ? (
                <ul className="divide-y">
                  {q.data.data.recentRequests.map((r) => (
                    <li key={r.id} className="flex justify-between gap-4 py-4">
                      <Link
                        className="font-medium underline"
                        href={`/procurements/${r.id}`}
                      >
                        {r.code} · {r.title || "Untitled draft"}
                      </Link>
                      <span className="text-xs capitalize">
                        {r.reviewStatus.toLowerCase().replaceAll("_", " ")}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty
                  title="No requests yet"
                  description="Your recent authorized procurement requests will appear here."
                />
              )}
            </section>
          ) : null}
          {identity.permissions.includes("rfps.read") ? (
            <section className="rounded-xl border bg-white p-6">
              <h2 className="mb-4 text-2xl font-semibold">Recent RFPs</h2>
              {q.data.data.recentRfps.length ? (
                <ul className="divide-y">
                  {q.data.data.recentRfps.map((r) => (
                    <li key={r.id} className="flex justify-between gap-4 py-4">
                      <Link
                        className="font-medium underline"
                        href={`/rfps/${r.id}`}
                      >
                        {r.code} · {r.title}
                      </Link>
                      <span className="text-xs">{r.status}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty
                  title="No RFPs yet"
                  description="Approve a request to begin sourcing."
                />
              )}
            </section>
          ) : null}
        </>
      )}
    </>
  );
}
