import { requirePageIdentity } from "@/lib/auth/page-session";
import { PerformanceReviewCreate } from "@/features/performance/reviews";
import { z } from "zod";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ contractId?: string | string[] }>;
}) {
  const identity = await requirePageIdentity("performance.manage");
  return (
    <PerformanceReviewCreate
      identity={identity}
      contractId={z.uuid().safeParse((await searchParams).contractId).data}
    />
  );
}
