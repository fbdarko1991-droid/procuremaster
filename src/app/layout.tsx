import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { PackageCheck } from "lucide-react";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ProcureMaster",
  description:
    "A shared workspace for procurement teams, vendors, sourcing, and spend.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Providers>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:p-4 focus:text-primary-foreground"
          >
            Skip to content
          </a>
          <header className="flex h-[72px] items-center justify-between border-b bg-card px-8">
            <Link
              href="/"
              aria-label="ProcureMaster home"
              className="flex items-center gap-3 font-semibold"
            >
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary">
                <PackageCheck className="size-6" aria-hidden="true" />
              </span>
              ProcureMaster
            </Link>
            <span className="text-xs font-medium text-muted-foreground">
              Procurement workspace
            </span>
          </header>
          <main
            id="main-content"
            tabIndex={-1}
            className="min-h-[calc(100vh-72px)] p-8 outline-none"
          >
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
