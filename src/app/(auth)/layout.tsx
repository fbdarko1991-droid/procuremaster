import Link from "next/link";
import { PackageCheck } from "lucide-react";
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-primary focus:p-4"
      >
        Skip to content
      </a>
      <header className="flex h-[72px] items-center border-b bg-white px-8">
        <Link href="/login" className="flex items-center gap-3 font-semibold">
          <span className="rounded-lg bg-primary p-2">
            <PackageCheck className="size-6" aria-hidden="true" />
          </span>
          ProcureMaster
        </Link>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className="min-h-[calc(100vh-72px)] p-8 outline-none"
      >
        {children}
      </main>
    </>
  );
}
