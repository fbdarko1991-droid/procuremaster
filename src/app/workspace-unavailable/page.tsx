import Link from "next/link";
import { buttonClassName } from "@/components/ui/button";
export default function WorkspaceUnavailable() {
  return (
    <main className="flex min-h-screen flex-col items-start gap-4 p-8">
      <h1 className="text-3xl font-bold">Workspace temporarily unavailable</h1>
      <p>
        We could not load your workspace. Please try signing in again or contact
        your administrator.
      </p>
      <Link className={buttonClassName} href="/login">
        Return to sign in
      </Link>
    </main>
  );
}
