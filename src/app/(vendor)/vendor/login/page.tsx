import { VendorAuth } from "@/features/vendor/vendor-auth";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return <VendorAuth mode="login" unavailable={error === "unavailable"} />;
}
