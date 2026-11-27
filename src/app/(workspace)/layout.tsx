import { requirePageIdentity } from "@/lib/auth/page-session";
import { WorkspaceShell } from "@/features/identity/workspace-shell";
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const identity = await requirePageIdentity();
  return <WorkspaceShell identity={identity}>{children}</WorkspaceShell>;
}
