import { requirePageIdentity } from "@/lib/auth/page-session";
import { RfpBuilderScreen } from "@/features/rfps/rfp-builder";
export default async function RfpPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [identity, { id }] = await Promise.all([
    requirePageIdentity("rfps.read"),
    params,
  ]);
  return <RfpBuilderScreen id={id} identity={identity} />;
}
