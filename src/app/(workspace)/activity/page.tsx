import { RecordActivity } from "@/features/communication/record-activity";
import { PageHeader } from "@/features/identity/ui";
import { requirePageIdentity } from "@/lib/auth/page-session";

export default async function Page() {
  await requirePageIdentity();
  return (
    <>
      <PageHeader
        title="Workspace activity"
        description="Recent events across records you can access."
      />
      <section
        className="rounded-xl border bg-white p-4 sm:p-6"
        aria-label="Workspace activity"
      >
        <RecordActivity path="communication/activity" global />
      </section>
    </>
  );
}
