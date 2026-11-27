import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
import JSZip from "jszip";
import type {
  ProcurementDetail,
  RfpDetail,
  Notification,
} from "../../src/types/procurement";

test.use({ trace: "off", actionTimeout: 20_000 });
const headers = { Origin: "http://127.0.0.1:3000" };
async function login(page: Page, role: string) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(process.env[`DEMO_${role}_EMAIL`]!);
  await page
    .getByLabel(/^Password/)
    .fill(process.env[`DEMO_${role}_PASSWORD`]!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
}
async function data<T>(response: APIResponse | Response): Promise<T> {
  expect(
    response.status(),
    `Unexpected response from ${new URL(response.url()).pathname}`,
  ).toBe(200);
  return (await response.json()).data as T;
}
async function requestRecord(page: Page, id: string) {
  return data<ProcurementDetail>(
    await page.request.get(`/api/v1/procurements/${id}`),
  );
}
async function rfpRecord(page: Page, id: string) {
  return data<RfpDetail>(await page.request.get(`/api/v1/rfps/${id}`));
}
async function action(page: Page, name: string, endpoint: string) {
  const response = page.waitForResponse(
    (r) => r.url().endsWith(endpoint) && r.request().method() === "POST",
  );
  await page.getByRole("button", { name, exact: true }).click();
  return data<ProcurementDetail | RfpDetail>(await response);
}

test.describe("live procurement intake and RFP lifecycle", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(
    process.env.LIVE_PROCUREMENT_TESTS !== "1",
    "Requires applied Release 4 migrations and ignored local demo credentials.",
  );
  test.setTimeout(300_000);
  test("draft recovery, attachment, clarification, approval, manual RFP, history, publication and exports", async ({
    browser,
  }) => {
    const managerContext = await browser.newContext();
    const ownerContext = await browser.newContext();
    const financeContext = await browser.newContext();
    const manager = await managerContext.newPage();
    const owner = await ownerContext.newPage();
    const finance = await financeContext.newPage();
    const errors: string[] = [];
    for (const page of [manager, owner, finance]) {
      page.on("pageerror", () => errors.push("Browser runtime error"));
      page.on("console", (message) => {
        if (message.type() === "error") {
          const location = new URL(message.location().url || page.url())
            .pathname;
          const status = message
            .text()
            .match(/Failed to load resource:.*?\b(\d{3})\b/)?.[1];
          errors.push(
            `Browser console error at ${location}: ${status ?? "application error"}`,
          );
        }
      });
    }
    try {
      await login(manager, "ADMIN");
      await login(owner, "DEPARTMENT");
      const identity = await data<{ user: { id: string } }>(
        await owner.request.get("/api/v1/auth/me"),
      );
      const suffix = Date.now();
      const title = `Release 4 browser request ${suffix}`;
      const department = await data<{ id: string }>(
        await manager.request.post("/api/v1/departments", {
          headers,
          data: {
            name: `Browser department ${suffix}`,
            headUserId: identity.user.id,
            userIds: [identity.user.id],
          },
        }),
      );
      // No additional Auth accounts or external messages are created by this suite.
      await owner.goto("/procurements/new");
      await owner.getByLabel("Request title").fill(title);
      await owner.getByLabel("Department").selectOption(department.id);
      await owner
        .getByLabel("Business justification")
        .fill(
          "Replace obsolete equipment with supported, energy efficient units.",
        );
      await owner
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await expect(owner.getByLabel("Requirement description")).toBeVisible();
      const id = new URL(owner.url()).searchParams.get("draft")!;
      expect(id).toBeTruthy();
      await owner.reload();
      await expect(owner.getByLabel("Requirement description")).toBeVisible();
      expect((await requestRecord(owner, id)).wizardStep).toBe(2);
      expect((await requestRecord(owner, id)).title).toBe(title);
      const partial = await requestRecord(owner, id);
      expect(
        (
          await owner.request.post(`/api/v1/procurements/${id}/actions`, {
            headers,
            data: { expectedRevision: partial.revision, action: "submit" },
          })
        ).status(),
      ).toBe(400);
      await owner
        .getByLabel("Requirement description")
        .fill("Supply ten supported workstations and installation services.");
      await owner
        .getByLabel("Requirement items (one per line)")
        .fill("Three year warranty\nInstallation included");
      await owner
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await owner.getByLabel("Estimated budget").fill("15000.50");
      await owner.getByLabel("Required delivery date").fill("2027-12-01");
      await owner
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await owner
        .getByRole("button", { name: "Upload document", exact: true })
        .click();
      const attachmentName = `request-${suffix}.png`;
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=",
        "base64",
      );
      await owner.getByLabel("Choose document").setInputFiles({
        name: attachmentName,
        mimeType: "image/png",
        buffer: png,
      });
      const completed = owner.waitForResponse((r) =>
        r.url().endsWith("/api/v1/documents/uploads/complete"),
      );
      await owner.getByRole("button", { name: "Upload and save" }).click();
      const document = await data<{ id: string }>(await completed);
      await expect(
        owner
          .getByRole("dialog")
          .getByRole("heading", { name: attachmentName, exact: true }),
      ).toBeVisible();
      await owner.getByRole("button", { name: "Close panel" }).click();
      await owner
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await action(
        owner,
        "Submit procurement request",
        `/api/v1/procurements/${id}/actions`,
      );
      await expect(owner).toHaveURL(new RegExp(`/procurements/${id}$`));
      expect((await requestRecord(owner, id)).reviewStatus).toBe("SUBMITTED");
      const notifications = await data<Notification[]>(
        await manager.request.get("/api/v1/notifications?pageSize=100"),
      );
      expect(notifications.some((n) => n.href === `/procurements/${id}`)).toBe(
        true,
      );
      await manager.goto(`/procurements/${id}`);
      await manager
        .getByLabel("Review comment / decision reason")
        .fill("Please confirm installation includes data migration.");
      await action(
        manager,
        "Request clarification",
        `/api/v1/procurements/${id}/actions`,
      );
      await owner.reload();
      await owner.getByRole("link", { name: "Continue editing" }).click();
      await expect(
        owner.getByRole("button", { name: "Resubmit procurement request" }),
      ).toBeVisible();
      await owner
        .getByRole("button", { name: "Previous step", exact: true })
        .click();
      await owner
        .getByRole("button", { name: "Previous step", exact: true })
        .click();
      await owner.getByLabel("Estimated budget").fill("15050.50");
      await owner
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await owner
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await action(
        owner,
        "Resubmit procurement request",
        `/api/v1/procurements/${id}/actions`,
      );
      await manager.reload();
      await action(
        manager,
        "Approve for RFP",
        `/api/v1/procurements/${id}/actions`,
      );
      expect((await requestRecord(manager, id)).reviewStatus).toBe("APPROVED");
      await owner.goto(`/procurements/${id}`);
      await owner.getByRole("tab", { name: "Amendments", exact: true }).click();
      await owner
        .getByRole("button", { name: "Request amendment", exact: true })
        .click();
      await owner
        .getByLabel("Reason for amendment")
        .fill("Installation scope now includes data migration.");
      await owner
        .getByLabel("Change summary")
        .fill("Increase installation budget");
      await owner.getByLabel("Proposed estimated budget").fill("16000.50");
      await action(
        owner,
        "Submit amendment for review",
        `/api/v1/procurements/${id}/amendments`,
      );
      await manager.reload();
      await manager
        .getByRole("tab", { name: "Amendments", exact: true })
        .click();
      const amendment = (await requestRecord(manager, id)).amendments[0]!;
      await action(
        manager,
        "Approve amendment",
        `/api/v1/procurements/${id}/amendments/${amendment.id}/decision`,
      );
      expect(Number((await requestRecord(owner, id)).estimatedBudget)).toBe(
        16000.5,
      );
      await manager.getByRole("tab", { name: "Overview", exact: true }).click();
      expect(
        (
          await manager.request.get(
            `/api/v1/documents/${document.id}/content?disposition=download`,
          )
        ).status(),
      ).toBe(200);
      await manager
        .getByRole("button", { name: "Create RFP", exact: true })
        .click();
      await expect(manager).toHaveURL(/\/rfps\/[0-9a-f-]+$/);
      const rfpId = manager.url().split("/").at(-1)!;
      let rfp = await rfpRecord(manager, rfpId);
      expect(rfp.criteria.map((c) => Number(c.weight))).toEqual([
        50, 15, 15, 20,
      ]);
      // Fill all mandatory sections through the same authenticated API, then exercise the editor and lifecycle in the UI.
      rfp = await data<RfpDetail>(
        await manager.request.put(`/api/v1/rfps/${rfpId}`, {
          headers,
          data: {
            expectedRevision: rfp.revision,
            title: `${title} RFP`,
            submissionDeadline: "2027-11-30T12:00:00Z",
            sections: rfp.sections.map((s) => ({
              ...s,
              body: `Manual ${s.key} content for ${suffix}`,
              richText: null,
              aiGenerated: false,
            })),
            criteria: rfp.criteria,
            changeSummary: "Complete manual RFP content",
            generatedByAi: false,
          },
        }),
      );
      const completeVersionId = rfp.versions[0]!.id;
      await manager.reload();
      await manager.getByLabel("RFP title").fill(`${title} revised RFP`);
      await expect(manager.getByRole("status")).toHaveText(
        "Saved as a new version.",
        { timeout: 30_000 },
      );
      rfp = await rfpRecord(manager, rfpId);
      expect(rfp.versions[0]!.title).toBe(`${title} revised RFP`);
      const stale = await manager.request.put(`/api/v1/rfps/${rfpId}`, {
        headers,
        data: {
          expectedRevision: rfp.revision - 1,
          title: "Stale overwrite",
          sections: rfp.sections,
          criteria: rfp.criteria,
          submissionDeadline: rfp.submissionDeadline,
          changeSummary: "Must fail",
        },
      });
      expect(stale.status()).toBe(409);
      await manager.getByRole("tab", { name: "Versions", exact: true }).click();
      const completeVersion = rfp.versions.find(
        (v) => v.id === completeVersionId,
      )!;
      const card = manager
        .locator("div.rounded-xl")
        .filter({
          has: manager.getByRole("heading", {
            name: `Version ${completeVersion.versionNumber} · ${completeVersion.title}`,
            exact: true,
          }),
        })
        .last();
      await card
        .getByRole("button", { name: "Restore as new version" })
        .click();
      await expect(manager.getByRole("status")).toHaveText(
        "Previous content restored as a new version.",
      );
      expect((await rfpRecord(manager, rfpId)).versionNumber).toBe(
        rfp.versionNumber + 1,
      );
      await manager.getByRole("tab", { name: "Overview", exact: true }).click();
      await action(manager, "Publish RFP", `/api/v1/rfps/${rfpId}/actions`);
      await expect(manager.getByLabel("RFP title")).toBeDisabled();
      expect((await rfpRecord(manager, rfpId)).status).toBe("PUBLISHED");
      await manager.screenshot({
        path: "C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f/release-4-published-rfp.png",
        fullPage: true,
      });
      const pdf = await manager.request.get(
        `/api/v1/rfps/${rfpId}/export?format=pdf`,
      );
      expect(pdf.status()).toBe(200);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
      const word = await manager.request.get(
        `/api/v1/rfps/${rfpId}/export?format=docx`,
      );
      expect(word.status()).toBe(200);
      const zip = await JSZip.loadAsync(await word.body());
      const xml = await zip.file("word/document.xml")!.async("string");
      for (const section of rfp.sections)
        expect(xml).toContain(`Manual ${section.key} content for ${suffix}`);
      await action(manager, "Close RFP", `/api/v1/rfps/${rfpId}/actions`);
      expect((await rfpRecord(manager, rfpId)).status).toBe("CLOSED");
      await login(finance, "FINANCE");
      expect(
        (await finance.request.get(`/api/v1/procurements/${id}`)).status(),
      ).toBe(403);
      expect(
        (await finance.request.get(`/api/v1/rfps/${rfpId}`)).status(),
      ).toBe(403);
      expect(
        (
          await finance.request.get(`/api/v1/documents/${document.id}/content`)
        ).status(),
      ).toBe(403);
      const foreignNotification = notifications.find(
        (n) => n.href === `/procurements/${id}`,
      )!;
      expect([403, 404]).toContain(
        (
          await finance.request.post(
            `/api/v1/notifications/${foreignNotification.id}/read`,
            { headers, data: {} },
          )
        ).status(),
      );
      expect(errors).toEqual([]);
    } finally {
      await Promise.all([
        managerContext.close(),
        ownerContext.close(),
        financeContext.close(),
      ]);
    }
  });
});
