import Link from "next/link";
import { buttonClassName } from "@/components/ui/button";
export default function AccessDenied() {
  return (
    <main className="flex min-h-screen flex-col items-start gap-4 p-8">
      <h1 className="text-3xl font-bold">Access denied</h1>
      <p>You do not have permission to access this resource.</p>
      <Link className={buttonClassName} href="/dashboard">
        Return to dashboard
      </Link>
    </main>
  );
}
