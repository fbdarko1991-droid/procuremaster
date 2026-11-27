"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { Fact, Facts, surface } from "@/features/operations/ui";
import type { PerformanceSummary } from "@/types/performance";
export function score(value: number | null) {
  return value === null ? "Unavailable" : `${value.toFixed(1)}%`;
}
export function Scorecard({ item }: { item: PerformanceSummary }) {
  return (
    <section className={surface}>
      <h2 className="text-xl font-semibold">Vendor scorecard</h2>
      <Facts>
        <Fact name="Overall · delivery 50% / compliance 50%">
          {score(item.overallScore)}
        </Fact>
        <Fact name="Completed reviews">{item.reviewCount}</Fact>
        <Fact name="Delivery performance">{score(item.deliveryScore)}</Fact>
        <Fact name="Compliance score">{score(item.complianceScore)}</Fact>
        <Fact name="Trend">{item.trend ?? "Not enough completed reviews"}</Fact>
        <Fact name="Active commitments">
          {item.activeContracts} contracts · {item.activePos} purchase orders
        </Fact>
      </Facts>
      <p className="text-sm text-muted-foreground">
        Delivery uses completed orders with an issued expected date and recorded
        actual delivery. Compliance uses configured requirements and verified
        validity. Missing inputs stay unavailable; the two weights are not
        redistributed.
      </p>
      {item.risks.length ? (
        <ul className="list-disc space-y-2 pl-6">
          {item.risks.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      ) : (
        <p>No recorded risks.</p>
      )}
    </section>
  );
}
export function Exports({
  path,
  filters,
}: {
  path: string;
  filters?: URLSearchParams;
}) {
  function href(format: "pdf" | "xlsx") {
    const query = new URLSearchParams(filters);
    query.delete("page");
    query.delete("pageSize");
    query.set("format", format);
    return `/api/v1/${path}?${query}`;
  }
  return (
    <div className="flex flex-wrap gap-4">
      <a className="underline" href={href("pdf")}>
        Export PDF
      </a>
      <a className="underline" href={href("xlsx")}>
        Export Excel
      </a>
    </div>
  );
}
export function NoRecords({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed p-8">
      <p className="font-semibold">No records yet</p>
      <div className="mt-2 text-sm text-muted-foreground">{children}</div>
      <Link className="mt-4 inline-block underline" href="/performance">
        View vendor performance
      </Link>
    </div>
  );
}
export const reason = {
  name: "reason",
  label: "Reason for this evidence change",
  type: "textarea" as const,
  required: true,
};
