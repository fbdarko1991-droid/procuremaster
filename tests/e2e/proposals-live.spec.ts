import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { ProcurementDetail, RfpDetail } from "../../src/types/procurement";
import type { VendorIdentity, VendorInvitation } from "../../src/types/vendor";
import type { ProposalDetail } from "../../src/types/proposals";
import type {
  DocumentSummary,
  DocumentVersion,
} from "../../src/types/documents";

test.use({ trace: "off", video: "off", actionTimeout: 20_000 });
const headers = { Origin: "http://127.0.0.1:3000" };
const evidence =
  "C:/Users/Srdjan/.codex/visualizations/2026/11/17/01a1e97a-5e69-7710-8d7a-fbdf8d14587f";
function env(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}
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
async function get<T>(page: Page, path: string) {
  return data<T>(await page.request.get(`/api/v1/${path}`));
}
async function internalLogin(page: Page, role: string) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(env(`DEMO_${role}_EMAIL`));
  await page.getByLabel(/^Password/).fill(env(`DEMO_${role}_PASSWORD`));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
}
async function vendorLogin(page: Page, who: "A" | "B") {
  await post(page, "vendor/auth/login", {
    email: env(`VENDOR_${who}_EMAIL`),
    password: env(`VENDOR_${who}_PASSWORD`),
  });
  const identity = await get<VendorIdentity>(page, "vendor/auth/me");
  expect(
    identity.onboardingComplete,
    "Release 5 onboarding must pass before proposal verification",
  ).toBe(true);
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
    `${prefix}/uploads/reserve`,
    {
      fileName: name,
      mimeType: "application/pdf",
      fileSizeBytes: bytes.length,
      ...extra,
    },
  );
  expect(
    (
      await page.request.put(reservation.uploadUrl, {
        headers: { "Content-Type": "application/pdf" },
        data: bytes,
      })
    ).ok(),
  ).toBe(true);
  return post<DocumentSummary>(page, `${prefix}/uploads/complete`, {
    reservationId: reservation.reservationId,
  });
}
async function clickPost(page: Page, label: string, path: string) {
  const result = page.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/v1/${path}`) &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: label, exact: true }).click();
  return data<ProposalDetail>(await result);
}

test.describe("live proposal management", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(
    process.env.LIVE_PROPOSAL_TESTS !== "1",
    "Requires approved Release 6 migrations, passing Release 4/5 dependencies and ignored synthetic fixtures.",
  );
  test.setTimeout(360_000);
  test("vendor wizard, immutable replacement packages, manager review and contextual clarification", async ({
    browser,
  }) => {
    const contexts = await Promise.all(
      Array.from({ length: 5 }, () => browser.newContext()),
    );
    const [vendor, other, manager, owner, finance] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const errors: string[] = [];
    for (const page of [vendor!, other!, manager!, owner!, finance!]) {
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
      await vendorLogin(vendor!, "A");
      await vendorLogin(other!, "B");
      await internalLogin(manager!, "ADMIN");
      await internalLogin(owner!, "DEPARTMENT");
      const identity = await get<{ user: { id: string } }>(owner!, "auth/me");
      const suffix = Date.now();
      const department = await post<{ id: string }>(manager!, "departments", {
        name: `Proposal QA ${suffix}`,
        headUserId: identity.user.id,
        userIds: [identity.user.id],
      });
      let request = await post<ProcurementDetail>(owner!, "procurements", {
        idempotencyKey: randomUUID(),
        title: `Proposal sourcing ${suffix}`,
        description: "Supported workstation supply and installation",
        businessJustification: "Replace unsupported business equipment",
        estimatedBudget: "20000.00",
        requiredDeliveryDate: "2027-12-01",
        departmentId: department.id,
        requirements: ["Warranty and installation"],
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
      rfp = await data<RfpDetail>(
        await manager!.request.put(`/api/v1/rfps/${rfp.id}`, {
          headers,
          data: {
            expectedRevision: rfp.revision,
            title: `Proposal RFP ${suffix}`,
            submissionDeadline: "2027-11-30T12:00:00Z",
            sections: rfp.sections.map((section) => ({
              ...section,
              body: `Published ${section.key} requirements`,
              richText: null,
              aiGenerated: false,
            })),
            criteria: rfp.criteria,
            changeSummary: "Prepare live proposal fixture",
            generatedByAi: false,
          },
        }),
      );
      const exportResponse = await manager!.request.get(
        `/api/v1/rfps/${rfp.id}/export?format=pdf`,
      );
      expect(exportResponse.status()).toBe(200);
      const pdf = await exportResponse.body();
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      const replacement = Buffer.concat([
        pdf,
        Buffer.from("\n% QA replacement proposal binary\n"),
      ]);
      const compliance = await upload(
        vendor!,
        "vendor/documents",
        pdf,
        `proposal-compliance-${suffix}.pdf`,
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

      const creation = vendor!.waitForResponse(
        (response) =>
          response.url().endsWith("/api/v1/vendor/proposals") &&
          response.request().method() === "POST",
      );
      await vendor!.goto(`/vendor/rfps/${invitation.id}/respond`);
      let proposal = await data<ProposalDetail>(await creation);
      const id = proposal.id;
      await expect(
        vendor!.getByRole("heading", { name: "Prepare proposal", exact: true }),
      ).toBeVisible();
      expect(
        (await manager!.request.get(`/api/v1/proposals/${id}`)).status(),
      ).toBe(403);
      expect(
        (await other!.request.get(`/api/v1/vendor/proposals/${id}`)).status(),
      ).toBe(403);
      expect(
        (
          await vendor!.request.post(`/api/v1/vendor/proposals/${id}/submit`, {
            headers,
            data: {
              expectedRevision: proposal.revision,
              idempotencyKey: randomUUID(),
            },
          })
        ).status(),
      ).toBe(400);
      await vendor!
        .getByLabel(/^Proposal title/)
        .fill(`Vendor offer ${suffix}`);
      await vendor!
        .getByLabel(/^Executive summary/)
        .fill(
          "Original submitted summary with installation and three year warranty.",
        );
      await vendor!
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await expect(
        vendor!.getByText("Upload the main proposal document.", {
          exact: false,
        }),
      ).toBeVisible();
      await vendor!.reload();
      await expect(
        vendor!.getByText("Upload the main proposal document.", {
          exact: false,
        }),
      ).toBeVisible();
      proposal = await get(vendor!, `vendor/proposals/${id}`);
      expect(proposal.draft?.wizardStep).toBe(2);

      await vendor!
        .getByRole("button", { name: "Upload document", exact: true })
        .first()
        .click();
      const fileName = `offer-${suffix}.pdf`;
      await vendor!.getByLabel("Choose document").setInputFiles({
        name: fileName,
        mimeType: "application/pdf",
        buffer: pdf,
      });
      const uploaded = vendor!.waitForResponse((response) =>
        response
          .url()
          .endsWith(
            `/api/v1/vendor/proposals/${id}/documents/uploads/complete`,
          ),
      );
      await vendor!
        .getByRole("button", { name: "Upload and save", exact: true })
        .click();
      const document = await data<DocumentSummary>(await uploaded);
      await expect(
        vendor!
          .getByRole("dialog")
          .getByRole("heading", { name: fileName, exact: true }),
      ).toBeVisible();
      await vendor!
        .getByRole("button", { name: "Close panel", exact: true })
        .click();
      await vendor!
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await vendor!.getByLabel(/^Total proposed value/).fill("18000.50");
      await vendor!.getByLabel(/^Currency code/).fill("EUR");
      await vendor!
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await expect(
        vendor!.getByRole("button", { name: compliance.fileName, exact: true }),
      ).toBeVisible();
      await vendor!
        .getByRole("button", { name: "Save and continue", exact: true })
        .click();
      await vendor!
        .getByLabel("Submission / change notes")
        .fill("Initial complete offer");
      let submissionRequest:
        { expectedRevision: number; idempotencyKey: string } | undefined;
      let duplicateSubmission: ProposalDetail | undefined;
      await vendor!.route(
        `**/api/v1/vendor/proposals/${id}/submit`,
        async (route) => {
          submissionRequest = route.request().postDataJSON() as {
            expectedRevision: number;
            idempotencyKey: string;
          };
          const [original, duplicate] = await Promise.all([
            route.fetch(),
            vendor!.request.post(route.request().url(), {
              headers,
              data: submissionRequest,
            }),
          ]);
          duplicateSubmission = await data<ProposalDetail>(duplicate);
          await route.fulfill({ response: original });
        },
        { times: 1 },
      );
      proposal = await clickPost(
        vendor!,
        "Submit proposal",
        `vendor/proposals/${id}/submit`,
      );
      await expect(vendor!).toHaveURL(new RegExp(`/vendor/proposals/${id}$`));
      expect(proposal.currentVersionNumber).toBe(1);
      expect(proposal.code).toBeTruthy();
      expect(
        proposal.vendorName.trim(),
        "Proposal identifies its actual vendor company",
      ).not.toBe("");
      expect(proposal.completeness.complete).toBe(true);
      expect(duplicateSubmission!.currentVersionNumber).toBe(1);
      expect(duplicateSubmission!.code).toBe(proposal.code);
      expect(duplicateSubmission!.versions).toHaveLength(1);
      const replays = await Promise.all(
        [0, 1].map(() =>
          post<ProposalDetail>(
            vendor!,
            `vendor/proposals/${id}/submit`,
            submissionRequest!,
          ),
        ),
      );
      for (const replay of replays) {
        expect(replay.currentVersionNumber).toBe(1);
        expect(replay.versions).toHaveLength(1);
        expect(replay.code).toBe(proposal.code);
      }
      const firstVersion = proposal.versions[0]!;
      await vendor!.screenshot({
        path: `${evidence}/release-6-vendor-submission.png`,
        fullPage: true,
      });

      await manager!.goto("/proposals");
      await manager!
        .getByLabel("Search proposals")
        .fill(`Vendor offer ${suffix}`);
      await manager!
        .getByLabel("Status", { exact: true })
        .selectOption("SUBMITTED");
      const submittedLink = manager!.getByRole("link", {
        name: `${proposal.code} · ${firstVersion.title}`,
        exact: true,
      });
      await expect(submittedLink).toBeVisible();
      await manager!.screenshot({
        path: `${evidence}/release-6-manager-repository.png`,
        fullPage: true,
      });
      await submittedLink.click();
      await expect(manager!).toHaveURL(new RegExp(`/proposals/${id}$`));
      await expect(
        manager!.getByText(firstVersion.executiveSummary, { exact: true }),
      ).toBeVisible();
      const managerInitial = await get<ProposalDetail>(
        manager!,
        `proposals/${id}`,
      );
      expect(managerInitial.draft).toBeNull();
      let submittedFiles = await get<DocumentSummary[]>(
        manager!,
        `proposals/${id}/documents`,
      );
      const initialFile = submittedFiles.find(
        (file) => file.id === document.id,
      )!;
      expect(initialFile.versionNumber).toBe(1);
      expect(
        submittedFiles.some(
          (file) => file.id === compliance.id && file.versionNumber === 1,
        ),
      ).toBe(true);
      expect(
        (
          await manager!.request.get(
            `/api/v1/proposals/${id}/documents/${document.id}/content?versionId=${initialFile.versionId}`,
          )
        ).status(),
      ).toBe(200);
      await clickPost(manager!, "Begin review", `proposals/${id}/review`);

      proposal = await get(vendor!, `vendor/proposals/${id}`);
      proposal = await data<ProposalDetail>(
        await vendor!.request.put(`/api/v1/vendor/proposals/${id}`, {
          headers,
          data: {
            expectedRevision: proposal.revision,
            executiveSummary:
              "Replacement submitted summary with extended implementation support.",
            submissionNotes: "Second offer package",
            wizardStep: 5,
          },
        }),
      );
      const updatedDocument = await upload(
        vendor!,
        `vendor/proposals/${id}/documents`,
        replacement,
        `offer-${suffix}-v2.pdf`,
        { documentId: document.id, role: "PROPOSAL" },
      );
      expect(updatedDocument.versionNumber).toBe(2);
      await upload(
        vendor!,
        "vendor/documents",
        replacement,
        `proposal-compliance-${suffix}-v2.pdf`,
        { documentId: compliance.id },
      );
      const privateVersions = await get<DocumentVersion[]>(
        vendor!,
        `vendor/proposals/${id}/documents/${document.id}/versions`,
      );
      const privateFile = privateVersions.find(
        (version) => version.versionNumber === 2,
      )!;
      const unchanged = await get<ProposalDetail>(manager!, `proposals/${id}`);
      expect(unchanged.versions[0]!.executiveSummary).toBe(
        firstVersion.executiveSummary,
      );
      expect(unchanged.currentVersionNumber).toBe(1);
      expect(unchanged.draft).toBeNull();
      expect(
        (
          await manager!.request.get(
            `/api/v1/proposals/${id}/documents/${document.id}/content?versionId=${privateFile.id}`,
          )
        ).status(),
      ).toBe(403);
      const visibleVersions = await get<DocumentVersion[]>(
        manager!,
        `proposals/${id}/documents/${document.id}/versions`,
      );
      expect(visibleVersions.map((version) => version.versionNumber)).toEqual([
        1,
      ]);
      submittedFiles = await get(manager!, `proposals/${id}/documents`);
      expect(
        submittedFiles.find((file) => file.id === document.id)!.versionNumber,
      ).toBe(1);
      expect(
        submittedFiles.find((file) => file.id === compliance.id)!.versionNumber,
      ).toBe(1);

      await vendor!.goto(`/vendor/proposals/${id}/edit`);
      proposal = await clickPost(
        vendor!,
        "Submit proposal update",
        `vendor/proposals/${id}/submit`,
      );
      expect(proposal.currentVersionNumber).toBe(2);
      expect(proposal.versions).toHaveLength(2);
      const historical = await get<DocumentSummary[]>(
        manager!,
        `proposals/${id}/documents?versionId=${firstVersion.id}`,
      );
      const historicalFile = historical.find(
        (file) => file.id === document.id,
      )!;
      expect(historicalFile.versionNumber).toBe(1);
      const historicalResponse = await manager!.request.get(
        `/api/v1/proposals/${id}/documents/${document.id}/content?versionId=${historicalFile.versionId}`,
      );
      expect(historicalResponse.status()).toBe(200);
      expect((await historicalResponse.body()).equals(pdf)).toBe(true);
      submittedFiles = await get(manager!, `proposals/${id}/documents`);
      expect(
        submittedFiles.find((file) => file.id === document.id)!.versionNumber,
      ).toBe(2);
      expect(
        submittedFiles.find((file) => file.id === compliance.id)!.versionNumber,
      ).toBe(2);

      await manager!.reload();
      await manager!
        .getByRole("button", { name: "Request clarification", exact: true })
        .click();
      await manager!
        .getByLabel(/^Subject/)
        .fill("Confirm implementation schedule");
      await manager!
        .getByLabel(/^Clarification request/)
        .fill("Please confirm the supported installation window.");
      proposal = await clickPost(
        manager!,
        "Send clarification request",
        `proposals/${id}/clarifications`,
      );
      const clarification = proposal.clarifications[0]!;
      await vendor!.goto(`/vendor/proposals/${id}`);
      await vendor!
        .getByRole("tab", { name: "Messages · Clarifications", exact: true })
        .click();
      await vendor!
        .getByLabel(/^Your response/)
        .fill("Installation is available during the agreed weekend window.");
      await clickPost(
        vendor!,
        "Send clarification response",
        `vendor/proposals/${id}/clarifications/${clarification.id}/respond`,
      );
      await expect(
        vendor!.getByText(
          "Installation is available during the agreed weekend window.",
          { exact: true },
        ),
      ).toBeVisible();
      await manager!.reload();
      await manager!
        .getByRole("tab", { name: "Messages · Clarifications", exact: true })
        .click();
      await expect(
        manager!.getByText(
          "Installation is available during the agreed weekend window.",
          { exact: true },
        ),
      ).toBeVisible();
      proposal = await clickPost(
        manager!,
        "Close clarification",
        `proposals/${id}/clarifications/${clarification.id}/close`,
      );
      expect(proposal.clarifications[0]!.status).toBe("CLOSED");
      await expect(manager!.getByText(/^CLOSED · Requested/)).toBeVisible();
      await manager!.screenshot({
        path: `${evidence}/release-6-manager-clarification.png`,
        fullPage: true,
      });

      await manager!
        .getByRole("tab", { name: "Documents", exact: true })
        .click();
      await manager!
        .getByLabel("Document package")
        .selectOption(firstVersion.id);
      await manager!
        .getByRole("button", { name: fileName, exact: true })
        .click();
      await expect(
        manager!.getByRole("dialog").getByText(/^Page 1 of [1-9]\d*$/),
      ).toBeVisible({ timeout: 60_000 });
      await expect(
        manager!.getByRole("dialog").getByRole("status"),
      ).toHaveCount(0);
      await expect(manager!.getByRole("dialog").getByRole("alert")).toHaveCount(
        0,
      );
      await expect(
        manager!.getByRole("dialog").locator("canvas"),
      ).toBeVisible();
      const download = manager!.waitForEvent("download");
      await manager!
        .getByRole("link", { name: "Download", exact: true })
        .click();
      await download;
      await manager!.screenshot({
        path: `${evidence}/release-6-historical-package.png`,
        fullPage: true,
      });
      await manager!
        .getByRole("button", { name: "Close panel", exact: true })
        .click();

      for (const path of [
        `vendor/proposals/${id}`,
        `vendor/proposals/${id}/documents`,
        `vendor/proposals/${id}/documents/${document.id}/versions`,
        `vendor/proposals/${id}/documents/${document.id}/content`,
      ]) {
        expect([403, 404], `Cross-company denial: ${path}`).toContain(
          (await other!.request.get(`/api/v1/${path}`)).status(),
        );
      }
      expect(
        (
          await other!.request.post(
            `/api/v1/vendor/proposals/${id}/clarifications/${clarification.id}/respond`,
            {
              headers,
              data: {
                expectedRevision: clarification.revision,
                response: "Unauthorized response",
              },
            },
          )
        ).status(),
      ).toBe(403);
      await internalLogin(finance!, "FINANCE");
      for (const path of [
        `proposals/${id}`,
        `proposals/${id}/documents`,
        `proposals/${id}/documents/${document.id}/content`,
      ]) {
        expect((await finance!.request.get(`/api/v1/${path}`)).status()).toBe(
          403,
        );
      }
      expect(errors).toEqual([]);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
});
