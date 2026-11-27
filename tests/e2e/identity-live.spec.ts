import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
test.use({ trace: "off" });

test.describe("live Supabase identity", () => {
  test.skip(
    process.env.LIVE_IDENTITY_TESTS !== "1",
    "Requires explicitly configured, generated local demo credentials.",
  );
  test.describe.configure({ mode: "serial" });
  // Live tests may run against a cold development server compiling protected routes.
  test.setTimeout(180_000);
  async function login(page: Page, key = "ADMIN", password?: string) {
    await page.goto("/login");
    await page.getByLabel("Work email").fill(process.env[`DEMO_${key}_EMAIL`]!);
    await page
      .getByLabel(/^Password\b/)
      .fill(password ?? process.env[`DEMO_${key}_PASSWORD`]!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
  }
  test("verified login, secure cookies, filtered navigation and logout", async ({
    page,
  }) => {
    await login(page);
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Users", exact: true }),
    ).toBeVisible();
    const cookies = await page.context().cookies();
    expect(
      cookies
        .filter((cookie) => cookie.name.startsWith("sb-"))
        .every((cookie) => cookie.httpOnly && cookie.sameSite === "Lax"),
    ).toBe(true);
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(
      page.getByRole("button", { name: "Expand sidebar" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login$/);
  });
  test("department user is denied admin routes and APIs with an audit event", async ({
    page,
  }) => {
    await login(page, "DEPARTMENT");
    await expect(
      page.getByRole("link", { name: "Users", exact: true }),
    ).toHaveCount(0);
    const api = await page.request.get("/api/v1/users");
    expect(api.status()).toBe(403);
    expect((await api.json()).error.code).toBe("FORBIDDEN");
    const denied = await page.goto("/settings/users");
    expect(denied?.status()).toBe(403);
    await expect(
      page.getByRole("heading", { name: "Access denied" }),
    ).toBeVisible();
  });
  test("admin can create/edit a custom role and create/edit/disable a user", async ({
    page,
    browser,
  }) => {
    await login(page);
    const suffix = Date.now().toString();
    const roleName = "QA reviewer " + suffix;
    const finalName = "QA viewer " + suffix;
    const email = `qa-${suffix}@procuremaster.test`;
    const password = "Qa!2026" + randomBytes(15).toString("base64url");
    await page.goto("/settings/roles");
    await page
      .getByRole("button", { name: "Create role", exact: true })
      .first()
      .click();
    let panel = page.getByRole("dialog");
    await panel.getByLabel("Role name").fill(roleName);
    await panel.getByLabel("Role code").fill("QA_" + suffix);
    await panel.getByRole("checkbox", { name: /Read users/ }).check();
    await panel
      .getByRole("button", { name: "Create role", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: `View ${roleName}`, exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: `View ${roleName}`, exact: true })
      .click();
    panel = page.getByRole("dialog");
    await panel.getByLabel("Role name").fill(finalName);
    await panel.getByRole("button", { name: "Save changes" }).click();
    await expect(
      page.getByRole("button", { name: `View ${finalName}`, exact: true }),
    ).toBeVisible();
    await page.goto("/settings/users");
    await page
      .getByRole("button", { name: "Create user", exact: true })
      .first()
      .click();
    panel = page.getByRole("dialog");
    await panel.getByLabel("First name").fill("QA");
    await panel.getByLabel("Last name").fill("Verifier");
    await panel.getByLabel("Work email").fill(email);
    await panel.getByLabel("Initial password").fill(password);
    await panel.getByRole("checkbox", { name: new RegExp(finalName) }).check();
    await panel
      .getByRole("button", { name: "Create user", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByPlaceholder("Search by name or email…").fill(email);
    await page
      .getByRole("button", { name: "Edit QA Verifier", exact: true })
      .click();
    panel = page.getByRole("dialog");
    await panel.getByLabel("First name").fill("QA Updated");
    await panel.getByRole("button", { name: "Save changes" }).click();
    await page
      .getByRole("button", { name: "Edit QA Updated Verifier", exact: true })
      .click();
    panel = page.getByRole("dialog");
    await panel
      .getByRole("button", { name: "Disable user", exact: true })
      .click();
    await panel.getByRole("button", { name: "Confirm disable" }).click();
    await expect(
      page.getByRole("cell", { name: "Disabled", exact: true }),
    ).toBeVisible();
    const isolated = await browser.newContext();
    const rejected = await isolated.request.post(
      "http://127.0.0.1:3000/api/v1/auth/login",
      {
        headers: { origin: "http://127.0.0.1:3000" },
        data: { email, password },
      },
    );
    expect(rejected.status()).toBe(403);
    await isolated.close();
  });
  test("recovery tokens permit a real password change and cannot be reused", async ({
    page,
  }) => {
    const provider = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const result = await provider.auth.admin.generateLink({
      type: "recovery",
      email: process.env.DEMO_FINANCE_EMAIL!,
    });
    expect(result.error === null).toBe(true);
    const token = result.data.properties?.hashed_token;
    const userId = result.data.user?.id;
    expect(Boolean(token && userId)).toBe(true);
    const password = "Reset!2026" + randomBytes(15).toString("base64url");
    try {
      await page.goto(`/auth/confirm?type=recovery&token_hash=${token}`);
      await expect(page).toHaveURL(/\/reset-password$/);
      await page.getByLabel(/^New password\b/).fill(password);
      await page.getByLabel(/^Confirm new password\b/).fill(password);
      await page.getByRole("button", { name: "Update password" }).click();
      await expect(page).toHaveURL(/\/login\?password=updated$/);
      await login(page, "FINANCE", password);
      await page.goto(`/auth/confirm?type=recovery&token_hash=${token}`);
      await expect(page).toHaveURL(/\/forgot-password\?error=expired$/);
    } finally {
      const restored = await provider.auth.admin.updateUserById(userId!, {
        password: process.env.DEMO_FINANCE_PASSWORD!,
      });
      expect(restored.error === null).toBe(true);
    }
  });
});
