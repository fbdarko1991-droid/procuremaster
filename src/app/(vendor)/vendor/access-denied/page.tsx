import Link from "next/link";
export default function VendorAccessDenied() {
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-12">
      <h1 className="text-3xl font-bold">Access denied</h1>
      <p>This vendor account is unavailable. Contact the procurement team.</p>
      <Link href="/vendor/login" className="font-medium underline">
        Return to vendor sign in
      </Link>
    </main>
  );
}
