import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type {
  VendorRecord,
  VendorIdentity,
  VendorInvitation,
  VendorRfp,
} from "../../src/types/vendor";
import type { ProcurementDetail, RfpDetail } from "../../src/types/procurement";
import type { DocumentSummary } from "../../src/types/documents";

test.use({ trace: "off", video: "off", actionTimeout: 20_000 });
const headers = { Origin: "http://127.0.0.1:3000" };
const env = (key: string) => {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
};
const provider = (admin = false) =>
  createClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env(admin ? "SUPABASE_SERVICE_ROLE_KEY" : "NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
async function data<T>(response: APIResponse | Response): Promise<T> {
  expect(
    response.status(),
    `Unexpected response: ${new URL(response.url()).pathname}`,
  ).toBe(200);
  return (await response.json()).data as T;
}
async function post<T>(page: Page, path: string, body: unknown) {
  return data<T>(
    await page.request.post(`/api/v1/${path}`, { headers, data: body }),
  );
}
async function internalLogin(page: Page, role: string) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(env(`DEMO_${role}_EMAIL`));
  await page.getByLabel(/^Password/).fill(env(`DEMO_${role}_PASSWORD`));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
}
async function vendorSession(page: Page, who: "A" | "B") {
  const login = await page.request.post("/api/v1/vendor/auth/login", {
    headers,
    data: {
      email: env(`VENDOR_${who}_EMAIL`),
      password: env(`VENDOR_${who}_PASSWORD`),
    },
  });
  if (login.status() === 200) return;
  expect(
    [401, 403],
    "Vendor login must not conceal a service failure",
  ).toContain(login.status());
  const client = provider();
  const result = await client.auth.signInWithPassword({
    email: env(`VENDOR_${who}_EMAIL`),
    password: env(`VENDOR_${who}_INITIAL_PASSWORD`),
  });
  if (result.error || !result.data.session)
    throw new Error("Test provider sign-in failed");
  await post(page, "vendor/auth/confirm", {
    accessToken: result.data.session.access_token,
    refreshToken: result.data.session.refresh_token,
    invitationToken: env(`VENDOR_${who}_INVITATION_TOKEN`),
  });
  await page.goto("/vendor/activate");
  await expect(
    page.getByRole("heading", { name: "Activate your vendor account" }),
  ).toBeVisible();
  await page.getByLabel(/^Password/).fill(env(`VENDOR_${who}_PASSWORD`));
  await page.getByLabel("Confirm password").fill(env(`VENDOR_${who}_PASSWORD`));
  const activated = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/vendor/auth/activate") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Activate account", exact: true })
    .click();
  await data(await activated);
  await expect(page).toHaveURL(/\/vendor\/profile$/, { timeout: 90_000 });
  expect(
    (
      await page.request.post("/api/v1/vendor/auth/confirm", {
        headers,
        data: {
          accessToken: result.data.session.access_token,
          refreshToken: result.data.session.refresh_token,
          invitationToken: env(`VENDOR_${who}_INVITATION_TOKEN`),
        },
      })
    ).status(),
  ).toBeGreaterThanOrEqual(400);
  // Rejected replay clears its provisional cookies; establish the ordinary session again.
  await post(page, "vendor/auth/login", {
    email: env(`VENDOR_${who}_EMAIL`),
    password: env(`VENDOR_${who}_PASSWORD`),
  });
}
async function onboard(page: Page, ui: boolean) {
  await page.goto("/vendor/profile");
  if (ui) {
    await page.getByLabel(/^Country/).fill("Serbia");
    await page.getByLabel(/^City/).fill("Belgrade");
    await page.getByLabel(/^Address/).fill("QA Business Avenue 10");
    const saved = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/v1/vendor/profile") &&
        r.request().method() === "PUT",
    );
    await page.getByRole("button", { name: "Save company profile" }).click();
    await data(await saved);
  } else {
    const profile = await data<VendorRecord>(
      await page.request.get("/api/v1/vendor/profile"),
    );
    const contact = profile.contacts[0]!;
    await data(
      await page.request.put("/api/v1/vendor/profile", {
        headers,
        data: {
          expectedRevision: profile.revision,
          legalName: profile.legalName,
          country: "Serbia",
          city: "Belgrade",
          address: "QA Business Avenue 20",
          firstName: contact.firstName,
          lastName: contact.lastName,
        },
      }),
    );
  }
  const identity = await data<VendorIdentity>(
    await page.request.get("/api/v1/vendor/auth/me"),
  );
  expect(identity.onboardingComplete).toBe(true);
  const profile = await data<VendorRecord>(
    await page.request.get("/api/v1/vendor/profile"),
  );
  expect(profile.history.length).toBeGreaterThan(0);
}
async function upload(
  page: Page,
  prefix: string,
  bytes: Buffer,
  name: string,
  extra: Record<string, string> = {},
) {
  const reservation = await post<{ reservationId: string; uploadUrl: string }>(
    page,
    `${prefix}/uploads${prefix === "documents" ? "" : "/reserve"}`,
    {
      fileName: name,
      mimeType: "application/pdf",
      fileSizeBytes: bytes.length,
      ...extra,
    },
  );
  const result = await page.request.put(reservation.uploadUrl, {
    headers: { "Content-Type": "application/pdf" },
    data: bytes,
  });
  expect(result.ok()).toBe(true);
  return post<DocumentSummary>(page, `${prefix}/uploads/complete`, {
    reservationId: reservation.reservationId,
  });
}

test.describe("live vendor portal", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(
    process.env.LIVE_VENDOR_TESTS !== "1",
    "Requires approved hosted migrations and ignored test fixtures.",
  );
  test.setTimeout(300_000);
  test("activation, onboarding, published package, compliance versions and portal isolation", async ({
    browser,
  }) => {
    const contexts = await Promise.all(
      Array.from({ length: 4 }, () => browser.newContext()),
    );
    const [a, b, manager, owner] = await Promise.all(
      contexts.map((c) => c.newPage()),
    );
    const errors: string[] = [];
    for (const page of [a!, b!, manager!, owner!]) {
      page.on("pageerror", () => errors.push("Browser runtime error"));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push("Browser console error");
      });
    }
    try {
      await vendorSession(a!, "A");
      await vendorSession(b!, "B");
      await onboard(a!, true);
      await onboard(b!, false);
      await internalLogin(manager!, "ADMIN");
      await internalLogin(owner!, "DEPARTMENT");
      const identity = await data<{ user: { id: string } }>(
        await owner!.request.get("/api/v1/auth/me"),
      );
      const suffix = Date.now();
      const department = await post<{ id: string }>(manager!, "departments", {
        name: `Vendor QA ${suffix}`,
        headUserId: identity.user.id,
        userIds: [identity.user.id],
      });
      let request = await post<ProcurementDetail>(owner!, "procurements", {
        idempotencyKey: randomUUID(),
        title: `Vendor package ${suffix}`,
        description: "Supply supported office equipment",
        businessJustification: "Replace obsolete assets",
        estimatedBudget: "10000.00",
        requiredDeliveryDate: "2027-12-01",
        departmentId: department.id,
        requirements: ["Warranty required"],
        wizardStep: 5,
      });
      request = await post(owner!, `procurements/${request.id}/actions`, {
        action: "submit",
        expectedRevision: request.revision,
      });
      request = await post(manager!, `procurements/${request.id}/actions`, {
        action: "approve",
        expectedRevision: request.revision,
      });
      let rfp = await post<RfpDetail>(manager!, "rfps", {
        procurementRequestId: request.id,
      });
      const save = async (title: string) =>
        data<RfpDetail>(
          await manager!.request.put(`/api/v1/rfps/${rfp.id}`, {
            headers,
            data: {
              expectedRevision: rfp.revision,
              title,
              submissionDeadline: "2027-11-30T12:00:00Z",
              sections: rfp.sections.map((s) => ({
                ...s,
                body: `Published ${s.key} requirements`,
                richText: null,
                aiGenerated: false,
              })),
              criteria: rfp.criteria,
              changeSummary: "QA package",
              generatedByAi: false,
            },
          }),
        );
      rfp = await save(`Published vendor RFP ${suffix}`);
      const pdfResponse = await manager!.request.get(
        `/api/v1/rfps/${rfp.id}/export?format=pdf`,
      );
      expect(pdfResponse.status()).toBe(200);
      const pdf = await pdfResponse.body();
      const attached = await upload(
        manager!,
        "documents",
        pdf,
        `rfp-${suffix}.pdf`,
        { entityType: "RFP", entityId: rfp.id },
      );
      rfp = await post(manager!, `rfps/${rfp.id}/actions`, {
        action: "publish",
        expectedRevision: rfp.revision,
      });
      const invitation = await post<VendorInvitation>(
        manager!,
        `vendors/${env("VENDOR_A_COMPANY_ID")}/rfp-invitations`,
        { rfpId: rfp.id },
      );
      await a!.goto("/vendor/dashboard");
      await expect(
        a!.getByRole("heading", { name: "Vendor dashboard", exact: true }),
      ).toBeVisible();
      await expect(
        a!.getByRole("link", { name: new RegExp(rfp.title) }),
      ).toBeVisible();
      await expect(a!.getByText("Complete", { exact: true })).toBeVisible();
      await a!.screenshot({
        path: "C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/vendor-dashboard.png",
        fullPage: true,
      });
      await a!.goto("/vendor/rfps");
      await a!.getByRole("link", { name: new RegExp(rfp.title) }).click();
      await expect(
        a!.getByRole("heading", { name: rfp.title, exact: true }),
      ).toBeVisible();
      await a!.getByRole("button", { name: "Acknowledge receipt" }).click();
      await expect(a!.getByRole("status")).toHaveText("Receipt acknowledged.");
      const published = await data<VendorRfp>(
        await a!.request.get(`/api/v1/vendor/invitations/${invitation.id}`),
      );
      const packageDocuments = await data<DocumentSummary[]>(
        await a!.request.get(
          `/api/v1/vendor/invitations/${invitation.id}/documents`,
        ),
      );
      const publishedDocument = packageDocuments.find(
        (document) => document.id === attached.id,
      )!;
      expect(publishedDocument.versionId).toBeTruthy();
      for (const key of [
        "requestId",
        "estimatedBudget",
        "history",
        "createdBy",
        "proposals",
      ])
        expect(published).not.toHaveProperty(key);
      await a!
        .getByRole("button", { name: attached.fileName, exact: true })
        .click();
      await expect(
        a!.getByRole("dialog").getByText(/^Page 1 of [1-9]\d*$/),
      ).toBeVisible({
        timeout: 60_000,
      });
      await expect(a!.getByRole("dialog").getByRole("status")).toHaveCount(0);
      await expect(a!.getByRole("dialog").getByRole("alert")).toHaveCount(0);
      await expect(a!.getByRole("dialog").locator("canvas")).toBeVisible();
      const downloaded = a!.waitForEvent("download");
      await a!.getByRole("link", { name: "Download", exact: true }).click();
      await downloaded;
      await a!.getByRole("button", { name: "Close panel" }).click();
      await a!.screenshot({
        path: "C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/vendor-published-rfp.png",
        fullPage: true,
      });
      const first = await upload(
        a!,
        "vendor/documents",
        pdf,
        `compliance-${suffix}.pdf`,
      );
      const second = await upload(
        a!,
        "vendor/documents",
        pdf,
        `compliance-${suffix}-v2.pdf`,
        { documentId: first.id },
      );
      expect(second.versionNumber).toBe(2);
      const versions = await data<{ versionNumber: number }[]>(
        await a!.request.get(`/api/v1/vendor/documents/${first.id}/versions`),
      );
      expect(versions.map((v) => v.versionNumber)).toEqual([2, 1]);
      await a!.goto("/vendor/compliance");
      await expect(
        a!.getByRole("button", {
          name: `compliance-${suffix}-v2.pdf`,
          exact: true,
        }),
      ).toBeVisible();
      await a!.screenshot({
        path: "C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/vendor-compliance.png",
        fullPage: true,
      });
      expect(
        (
          await manager!.request.get(`/api/v1/documents/${first.id}/content`)
        ).status(),
      ).toBe(200);
      for (const path of [
        `vendor/invitations/${invitation.id}`,
        `vendor/invitations/${invitation.id}/documents/${attached.id}/content?versionId=${publishedDocument.versionId}`,
        `vendor/documents/${first.id}/versions`,
        `vendor/documents/${first.id}/content`,
      ])
        expect([403, 404], `Cross-vendor denial: ${path}`).toContain(
          (await b!.request.get(`/api/v1/${path}`)).status(),
        );
      expect((await a!.request.get("/api/v1/vendors")).status()).toBe(401);
      rfp = await post(manager!, `rfps/${rfp.id}/actions`, {
        action: "begin_revision",
        expectedRevision: rfp.revision,
      });
      rfp = await save(`PRIVATE DRAFT ${suffix}`);
      await upload(manager!, "documents", pdf, `private-draft-${suffix}.pdf`, {
        documentId: attached.id,
      });
      expect(
        await data<VendorRfp>(
          await a!.request.get(`/api/v1/vendor/invitations/${invitation.id}`),
        ),
      ).toEqual(published);
      const pinned = await data<DocumentSummary[]>(
        await a!.request.get(
          `/api/v1/vendor/invitations/${invitation.id}/documents`,
        ),
      );
      expect(pinned[0]!.versionNumber).toBe(1);
      // Both portals coexist in one cookie jar; logging out either preserves the other.
      await internalLogin(a!, "ADMIN");
      await post(a!, "auth/logout", {});
      expect((await a!.request.get("/api/v1/vendor/auth/me")).status()).toBe(
        200,
      );
      await internalLogin(a!, "ADMIN");
      await post(a!, "vendor/auth/logout", {});
      expect((await a!.request.get("/api/v1/auth/me")).status()).toBe(200);
      expect(
        (
          await b!.request.post("/api/v1/vendor/auth/login", {
            headers,
            data: {
              email: env("DEMO_ADMIN_EMAIL"),
              password: env("DEMO_ADMIN_PASSWORD"),
            },
          })
        ).status(),
      ).toBeGreaterThanOrEqual(400);
      expect(errors).toEqual([]);
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  });
  test("verified recovery, single use reset and rejection of relabeled ordinary sessions", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", () => errors.push("Browser runtime error"));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push("Browser console error");
    });
    const client = provider();
    const ordinary = await client.auth.signInWithPassword({
      email: env("VENDOR_A_EMAIL"),
      password: env("VENDOR_A_PASSWORD"),
    });
    if (!ordinary.data.session) throw new Error("Test provider login failed");
    expect(
      (
        await page.request.post("/api/v1/vendor/auth/confirm", {
          headers,
          data: {
            accessToken: ordinary.data.session.access_token,
            refreshToken: ordinary.data.session.refresh_token,
            type: "recovery",
          },
        })
      ).status(),
    ).toBe(403);
    const admin = provider(true);
    const link = await admin.auth.admin.generateLink({
      type: "recovery",
      email: env("VENDOR_A_EMAIL"),
    });
    if (link.error || !link.data.properties?.hashed_token)
      throw new Error("Administrative recovery link generation failed");
    const tokenHash = link.data.properties.hashed_token;
    try {
      await post(page, "vendor/auth/confirm", { tokenHash, type: "recovery" });
      await page.goto("/vendor/reset-password");
      await page.getByLabel(/^Password/).fill(`${env("VENDOR_A_PASSWORD")}X9!`);
      await page
        .getByLabel("Confirm password")
        .fill(`${env("VENDOR_A_PASSWORD")}X9!`);
      const reset = page.waitForResponse(
        (response) =>
          response.url().endsWith("/api/v1/vendor/auth/reset-password") &&
          response.request().method() === "POST",
      );
      await page.getByRole("button", { name: "Update password" }).click();
      await data(await reset);
      await expect(page).toHaveURL(/\/vendor\/login$/, { timeout: 60_000 });
      expect(
        (
          await page.request.post("/api/v1/vendor/auth/confirm", {
            headers,
            data: { tokenHash, type: "recovery" },
          })
        ).status(),
      ).toBeGreaterThanOrEqual(400);
      expect(
        (
          await page.request.post("/api/v1/vendor/auth/reset-password", {
            headers,
            data: {
              password: env("VENDOR_A_PASSWORD"),
              confirmPassword: env("VENDOR_A_PASSWORD"),
            },
          })
        ).status(),
      ).toBeGreaterThanOrEqual(400);
      expect(errors).toEqual([]);
    } finally {
      const restored = await admin.auth.admin.updateUserById(
        env("VENDOR_A_AUTH_ID"),
        { password: env("VENDOR_A_PASSWORD") },
      );
      if (restored.error)
        throw new Error("Test vendor password restoration failed");
    }
  });
});
