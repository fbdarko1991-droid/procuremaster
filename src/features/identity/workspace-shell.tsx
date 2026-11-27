"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Activity,
  ChartNoAxesCombined,
  CalendarClock,
  UsersRound,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  PackageCheck,
  LogOut,
  ChevronDown,
  Files,
  Building2,
  ClipboardList,
  FileText,
  Building,
} from "lucide-react";
import type { Identity } from "@/types/identity";
import { NotificationBell } from "@/features/procurement/notification-bell";
import { Button } from "@/components/ui/button";
import { api, ErrorNotice, secondaryClass } from "./ui";
export function WorkspaceShell({
  identity,
  children,
}: {
  identity: Identity;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false),
    [settings, setSettings] = useState(true),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const links = [
    {
      href: "/settings/departments",
      label: "Departments",
      permission: "departments.manage",
      Icon: Building2,
    },
    {
      href: "/settings/users",
      label: "Users",
      permission: "identity.users.read",
      Icon: UsersRound,
    },
    {
      href: "/settings/roles",
      label: "Roles & permissions",
      permission: "identity.roles.read",
      Icon: ShieldCheck,
    },
  ].filter((link) => identity.permissions.includes(link.permission));
  const nav = (href: string, label: string, Icon: typeof LayoutDashboard) => (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-label={label}
      aria-current={pathname === href ? "page" : undefined}
      className={`flex h-12 items-center gap-3 rounded-lg px-4 font-medium ${pathname === href ? "bg-primary text-foreground" : "text-muted-foreground hover:bg-muted"}`}
    >
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      {!collapsed ? label : null}
    </Link>
  );
  return (
    <div className="flex min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-primary focus:p-4"
      >
        Skip to content
      </a>
      <aside
        className={`${collapsed ? "w-[72px]" : "w-[280px]"} flex shrink-0 flex-col border-r bg-white`}
      >
        <Link
          href="/dashboard"
          aria-label="ProcureMaster dashboard"
          className="flex h-[72px] items-center gap-3 border-b px-6 font-semibold"
        >
          <PackageCheck className="size-6 shrink-0" aria-hidden="true" />
          {!collapsed ? "ProcureMaster" : null}
        </Link>
        <nav aria-label="Main navigation" className="space-y-6 p-3">
          {nav("/dashboard", "Dashboard", LayoutDashboard)}
          {nav("/activity", "Activity", Activity)}
          {identity.permissions.includes("reports.read")
            ? nav("/reports", "Reports", ChartNoAxesCombined)
            : null}
          {identity.permissions.includes("performance.read")
            ? nav("/performance", "Vendor performance", ChartNoAxesCombined)
            : null}
          {identity.permissions.includes("renewals.read")
            ? nav("/renewals", "Renewals", CalendarClock)
            : null}
          {identity.permissions.includes("vendors.read")
            ? nav("/vendors", "Vendors", Building)
            : null}
          {identity.permissions.some((permission) =>
            ["procurements.read_own", "procurements.read_all"].includes(
              permission,
            ),
          )
            ? nav("/procurements", "Procurement requests", ClipboardList)
            : null}
          {identity.permissions.some((permission) =>
            ["rfps.read", "rfps.manage"].includes(permission),
          )
            ? nav("/rfps", "RFPs", FileText)
            : null}
          {identity.permissions.includes("proposals.read")
            ? nav("/proposals", "Proposals", ClipboardList)
            : null}
          {identity.permissions.includes("approvals.read")
            ? nav("/approvals", "Approvals", ClipboardList)
            : null}
          {identity.permissions.includes("documents.read")
            ? nav("/documents", "Documents", Files)
            : null}
          {links.length ? (
            <div className="space-y-2">
              <button
                onClick={() => setSettings((value) => !value)}
                aria-expanded={settings}
                aria-label="Settings navigation"
                className="flex h-8 w-full items-center justify-between gap-2 px-4 text-xs font-medium text-muted-foreground"
              >
                {collapsed ? (
                  <ShieldCheck className="size-4" />
                ) : (
                  <>
                    SETTINGS
                    <ChevronDown
                      className={`size-4 ${settings ? "" : "-rotate-90"}`}
                    />
                  </>
                )}
              </button>
              {settings
                ? links.map(({ href, label, Icon }) => (
                    <div key={href}>{nav(href, label, Icon)}</div>
                  ))
                : null}
            </div>
          ) : null}
        </nav>
        <div className="mt-auto border-t p-3">
          <Button
            className={`${secondaryClass} w-full px-4`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? (
              <PanelLeftOpen />
            ) : (
              <>
                <PanelLeftClose />
                Collapse sidebar
              </>
            )}
          </Button>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex h-[72px] items-center justify-between gap-4 border-b bg-white px-8">
          <p className="text-xs font-medium text-muted-foreground">
            Organization workspace
          </p>
          <div className="flex items-center gap-6">
            {identity.permissions.includes("notifications.read") ? (
              <NotificationBell actorId={identity.user.id} />
            ) : null}
            <div>
              <p className="font-medium">
                {identity.user.firstName} {identity.user.lastName}
              </p>
              <p className="text-xs text-muted-foreground">
                {identity.user.email}
              </p>
            </div>
            <Button
              className={`${secondaryClass} px-4`}
              disabled={pending}
              onClick={async () => {
                setPending(true);
                setError("");
                try {
                  await api("auth/logout", {});
                  queryClient.clear();
                  router.replace("/login");
                  router.refresh();
                } catch (e) {
                  setError(
                    e instanceof Error ? e.message : "Unable to sign out.",
                  );
                  setPending(false);
                }
              }}
            >
              <LogOut />
              {pending ? "Signing out…" : "Sign out"}
            </Button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="p-8 outline-none">
          {error ? (
            <div className="mb-6">
              <ErrorNotice message={error} />
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
