import { requirePageIdentity } from "@/lib/auth/page-session";
import { DepartmentsScreen } from "@/features/procurement/departments-screen";
export default async function DepartmentsPage() {
  const identity = await requirePageIdentity("departments.read");
  return <DepartmentsScreen identity={identity} />;
}
