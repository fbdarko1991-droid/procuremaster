import Link from "next/link";
import { buttonClassName } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="text-muted-foreground">
        The page you are looking for is unavailable. Return to your workspace to
        continue.
      </p>
      <Link href="/" className={buttonClassName}>
        Return to ProcureMaster
      </Link>
    </div>
  );
}
