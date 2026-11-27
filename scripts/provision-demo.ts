/** Explicit, local demo provisioning. No emails sent. Never logs passwords, keys, or provider responses. */
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  appendFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const flags = new Set(process.argv.slice(2));
const accounts = [
  {
    key: "ADMIN",
    email: "admin@procuremaster.test",
    firstName: "Demo",
    lastName: "Administrator",
    role: "PROCUREMENT_MANAGER",
  },
  {
    key: "PROCUREMENT",
    email: "procurement@procuremaster.test",
    firstName: "Demo",
    lastName: "Procurement",
    role: "PROCUREMENT_MANAGER",
  },
  {
    key: "DEPARTMENT",
    email: "department@procuremaster.test",
    firstName: "Demo",
    lastName: "Department Head",
    role: "DEPARTMENT_HEAD",
  },
  {
    key: "FINANCE",
    email: "finance@procuremaster.test",
    firstName: "Demo",
    lastName: "Finance Approver",
    role: "FINANCE_APPROVER",
  },
];
const demoPath = resolve(".env.demo.local");
if (!existsSync(demoPath)) {
  writeFileSync(
    demoPath,
    accounts
      .map(
        (account) =>
          `DEMO_${account.key}_EMAIL=${account.email}\nDEMO_${account.key}_PASSWORD=${JSON.stringify("Pm!2026" + randomBytes(18).toString("base64url"))}`,
      )
      .join("\n") + "\n",
    { mode: 0o600 },
  );
}
process.loadEnvFile(demoPath);
if (!flags.has("--apply")) {
  console.log(
    "Prepared local-only credentials in ignored .env.demo.local. No provider or database changes made.",
  );
  console.log(
    "Proposed accounts: " + accounts.map((account) => account.email).join(", "),
  );
} else {
  try {
    process.loadEnvFile(resolve(".env.local"));
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url !== "https://biaobcpvzbsbiugyslhe.supabase.co" || !publicKey)
      throw new Error("target");
    let privateKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!privateKey && flags.has("--use-cli-auth-key")) {
      const raw = execFileSync(
        process.execPath,
        [
          resolve("node_modules/supabase/dist/supabase.js"),
          "projects",
          "api-keys",
          "--remote=biaobcpvzbsbiugyslhe",
          "--reveal",
          "--output-format",
          "json",
        ],
        { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
      const response: unknown = JSON.parse(raw);
      function findKey(value: unknown): string | undefined {
        if (Array.isArray(value)) {
          for (const row of value) {
            const key = findKey(row);
            if (key) return key;
          }
        }
        if (value && typeof value === "object") {
          const item = value as Record<string, unknown>;
          if (item.name === "service_role" && typeof item.api_key === "string")
            return item.api_key;
          for (const child of Object.values(item)) {
            const key = findKey(child);
            if (key) return key;
          }
        }
        return undefined;
      }
      privateKey = findKey(response);
    }
    if (!privateKey) throw new Error("configuration");
    const options = {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    };
    const provider = createClient(url, privateKey, options);
    const listed = await provider.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (listed.error) throw new Error("provider");
    const existing = listed.data.users;
    if (
      flags.has("--store-auth-key") &&
      !process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      const text = readFileSync(resolve(".env.local"), "utf8");
      if (!/^SUPABASE_SERVICE_ROLE_KEY=/m.test(text))
        appendFileSync(
          resolve(".env.local"),
          "\nSUPABASE_SERVICE_ROLE_KEY=" + JSON.stringify(privateKey) + "\n",
        );
      else throw new Error("existing-key-setting");
    }
    async function createAuth(account: (typeof accounts)[number]) {
      const found = existing.find((user) => user.email === account.email);
      if (found) return { id: found.id, fresh: false };
      const password = process.env[`DEMO_${account.key}_PASSWORD`];
      if (!password) throw new Error("credentials");
      const result = await provider.auth.admin.createUser({
        email: account.email,
        password,
        email_confirm: true,
      });
      if (result.error || !result.data.user) throw new Error("provider-create");
      return { id: result.data.user.id, fresh: true };
    }
    const admin = accounts[0]!;
    const adminAuth = await createAuth(admin);
    if (adminAuth.fresh) {
      const boot = await provider.rpc("identity_bootstrap_admin", {
        p_auth_id: adminAuth.id,
        p_email: admin.email,
        p_first_name: admin.firstName,
        p_last_name: admin.lastName,
        p_organization_name: "ProcureMaster",
      });
      if (boot.error) {
        await provider.auth.admin.deleteUser(adminAuth.id);
        throw new Error("bootstrap");
      }
    }
    // All ordinary application queries and writes below use the public key + administrator's session.
    const session = createClient(url, publicKey, options);
    const signed = await session.auth.signInWithPassword({
      email: admin.email,
      password: process.env.DEMO_ADMIN_PASSWORD!,
    });
    if (signed.error) throw new Error("seed-login");
    const roles = await session.rpc("identity_list_roles");
    if (roles.error || !Array.isArray(roles.data))
      throw new Error("seed-roles");
    for (const account of accounts.slice(1)) {
      const auth = await createAuth(account);
      if (!auth.fresh) continue;
      const role = roles.data.find(
        (row: Record<string, unknown>) => row.code === account.role,
      ) as { id: string } | undefined;
      if (!role) throw new Error("seed-role");
      const result = await session.rpc("identity_create_user", {
        p_auth_id: auth.id,
        p_email: account.email,
        p_first_name: account.firstName,
        p_last_name: account.lastName,
        p_role_ids: [role.id],
        p_status: "ACTIVE",
      });
      if (result.error) {
        await provider.auth.admin.deleteUser(auth.id);
        throw new Error("seed-profile");
      }
    }
    await session.auth.signOut({ scope: "local" });
    console.log(
      "Demo identities provisioned for ProcureMaster. Credentials remain in ignored .env.demo.local; no passwords or keys are displayed.",
    );
  } catch {
    console.error(
      "Provisioning did not complete. No credentials or provider responses are displayed. Check local configuration and authorized project access before retrying.",
    );
    process.exitCode = 1;
  }
}
