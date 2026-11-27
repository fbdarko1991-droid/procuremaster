import { notFound } from "next/navigation";
import { requirePageIdentity } from "@/lib/auth/page-session";
import { ReportDetail } from "@/features/reporting/report-detail";
import { reportCodeSchema } from "@/schemas/reporting";

export default async function ReportPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { user } = await requirePageIdentity("reports.read");
  const { code } = await params;
  const parsed = reportCodeSchema.safeParse(code);
  if (!parsed.success) notFound();

  return <ReportDetail key={code} code={parsed.data} userId={user.id} />;
}
