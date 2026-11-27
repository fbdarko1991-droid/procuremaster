"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/features/procurement/notification-bell";
import { api, ErrorNotice, secondaryClass } from "@/features/identity/ui";
import type { VendorIdentity } from "@/types/vendor";

export function VendorShell({
  identity,
  children,
}: {
  identity: VendorIdentity;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-white px-6 py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-6">
          <Link href="/vendor/dashboard" className="text-xl font-bold">
            ProcureMaster{" "}
            <span className="text-sm font-normal text-muted-foreground">
              Vendor portal
            </span>
          </Link>
          <span className="ml-auto text-sm">
            {identity.company.displayName || identity.company.legalName}
          </span>
          <NotificationBell actorId={identity.contact.id} vendor />
          <Button
            className={secondaryClass}
            disabled={pending}
            onClick={async () => {
              setPending(true);
              setError("");
              try {
                await api("vendor/auth/logout", {});
                queryClient.removeQueries({
                  predicate: (query) =>
                    String(query.queryKey[0]).startsWith("vendor-") ||
                    String(query.queryKey[1]).startsWith("vendor/"),
                });
                router.replace("/vendor/login");
                router.refresh();
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Unable to sign out.",
                );
                setPending(false);
              }
            }}
          >
            {pending ? "Signing out…" : "Sign out"}
          </Button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-6 py-8">
        <nav
          aria-label="Vendor navigation"
          className="mb-8 flex flex-wrap gap-3"
        >
          {(
            [
              ["/vendor/dashboard", "Dashboard"],
              ["/vendor/profile", "Company profile"],
              ["/vendor/compliance", "Compliance documents"],
              ["/vendor/rfps", "RFP invitations"],
              ["/vendor/proposals", "All proposals"],
              ["/vendor/proposals/drafts", "Draft proposals"],
              ["/vendor/proposals/submitted", "Submitted proposals"],
            ] as const
          ).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={pathname === href ? "page" : undefined}
              className={`rounded-lg border px-4 py-3 font-medium ${pathname === href ? "bg-primary text-foreground" : "bg-white"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        {error ? <ErrorNotice message={error} /> : null}
        {!identity.onboardingComplete ? (
          <div className="mb-6 rounded-lg border bg-white p-4">
            Complete your{" "}
            <Link href="/vendor/profile" className="font-medium underline">
              company profile
            </Link>{" "}
            to access procurement invitations.
          </div>
        ) : null}
        <main>{children}</main>
      </div>
    </div>
  );
}
