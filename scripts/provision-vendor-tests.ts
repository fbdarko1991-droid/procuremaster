/** Opt-in test setup. No emails sent, no secrets printed, no existing account passwords changed. */
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
if (!process.argv.includes("--apply")) {
  process.stdout.write(
    "Prepared: create two reserved .test vendor accounts and write ignored local test credentials. Use --apply for this configured project.\n",
  );
  process.exit(0);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (
  url !== "https://biaobcpvzbsbiugyslhe.supabase.co" ||
  !process.env.SUPABASE_SERVICE_ROLE_KEY ||
  !process.env.DEMO_ADMIN_EMAIL ||
  !process.env.DEMO_ADMIN_PASSWORD
)
  throw new Error("Configured ProcureMaster credentials are required.");
const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options),
  manager = createClient(
    url,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    options,
  );
const login = await manager.auth.signInWithPassword({
  email: process.env.DEMO_ADMIN_EMAIL,
  password: process.env.DEMO_ADMIN_PASSWORD,
});
if (login.error) throw new Error("Manager test authentication failed.");
const output: Record<string, string> = {};
const suffix = Date.now().toString();
try {
  for (const key of ["A", "B"]) {
    const email = `vendor-${key.toLowerCase()}-${suffix}@procuremaster.test`,
      initialPassword = `Initial!${randomBytes(24).toString("base64url")}9aA`,
      password = `Vendor!${randomBytes(24).toString("base64url")}9aA`,
      token = randomBytes(32).toString("base64url");
    const company = await manager.rpc("vendor_admin_dispatch", {
      p_operation: "companies.create",
      p_payload: {
        legalName: `Vendor browser ${key} ${suffix}`,
        idempotencyKey: randomUUID(),
      },
    });
    if (company.error || !company.data?.id)
      throw new Error("Vendor test company creation failed.");
    const reserved = await manager.rpc("vendor_admin_dispatch", {
      p_operation: "contacts.reserve",
      p_payload: {
        vendorId: company.data.id,
        email,
        firstName: `Vendor${key}`,
        lastName: "Tester",
        isPrimaryContact: true,
        invitationDigest: createHash("sha256").update(token).digest("hex"),
        expiresAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
      },
    });
    if (reserved.error || !reserved.data?.contact?.id)
      throw new Error("Vendor test invitation reservation failed.");
    const provider = await admin.auth.admin.createUser({
      email,
      password: initialPassword,
      email_confirm: true,
    });
    if (provider.error || !provider.data.user)
      throw new Error("Vendor test provider account creation failed.");
    const bound = await manager.rpc("vendor_admin_dispatch", {
      p_operation: "contacts.bind",
      p_payload: {
        contactId: reserved.data.contact.id,
        authId: provider.data.user.id,
      },
    });
    if (bound.error) throw new Error("Vendor test provider binding failed.");
    Object.assign(output, {
      [`VENDOR_${key}_EMAIL`]: email,
      [`VENDOR_${key}_INITIAL_PASSWORD`]: initialPassword,
      [`VENDOR_${key}_PASSWORD`]: password,
      [`VENDOR_${key}_INVITATION_TOKEN`]: token,
      [`VENDOR_${key}_COMPANY_ID`]: company.data.id,
      [`VENDOR_${key}_CONTACT_ID`]: reserved.data.contact.id,
      [`VENDOR_${key}_AUTH_ID`]: provider.data.user.id,
    });
    writeFileSync(
      ".env.vendor-demo.local",
      Object.entries(output)
        .map(([name, value]) => `${name}=${value}`)
        .join("\n") + "\n",
      { mode: 0o600 },
    );
  }
  process.stdout.write(
    "Two vendor test accounts prepared. Credentials saved only in ignored .env.vendor-demo.local; no emails sent.\n",
  );
} finally {
  await manager.auth.signOut({ scope: "local" });
}
