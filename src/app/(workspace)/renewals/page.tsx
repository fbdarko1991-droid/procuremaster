import { requirePageIdentity } from "@/lib/auth/page-session";
import { RenewalList } from "@/features/performance/renewal-list";
import { z } from "zod";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    vendorId?: string | string[];
    search?: string | string[];
  }>;
}) {
  const identity = await requirePageIdentity("renewals.read");
  const query = await searchParams;
  return (
    <RenewalList
      identity={identity}
      initialSearch={z.string().trim().max(200).safeParse(query.search).data}
      initialVendorId={z.uuid().safeParse(query.vendorId).data}
    />
  );
}
