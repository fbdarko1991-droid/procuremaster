import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "ProcureMaster Vendor Portal",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export default function VendorLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
