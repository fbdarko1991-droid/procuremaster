import {
  test,
  expect,
  type Page,
  type APIResponse,
  type Response,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { ProcurementDetail, RfpDetail } from "../../src/types/procurement";
import type { ProposalDetail } from "../../src/types/proposals";
import type { VendorInvitation } from "../../src/types/vendor";
import type { DocumentSummary } from "../../src/types/documents";
import type { ApprovalDetail } from "../../src/types/approvals";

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
async function login(page: Page, role: string) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(env(`DEMO_${role}_EMAIL`));
  await page.getByLabel(/^Password/).fill(env(`DEMO_${role}_PASSWORD`));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
}
async function upload(
  page: Page,
  prefix: string,
  pdf: Buffer,
  name: string,
  extra: Record<string, string> = {},
) {
  const reservation = await post<{ reservationId: string; uploadUrl: string }>(
    page,
    `${prefix}/uploads/reserve`,
    {
      fileName: name,
      mimeType: "application/pdf",
      fileSizeBytes: pdf.length,
      ...extra,
    },
  );
  expect(
    (
      await page.request.put(reservation.uploadUrl, {
        headers: { "Content-Type": "application/pdf" },
        data: pdf,
      })
    ).ok(),
  ).toBe(true);
  return post<DocumentSummary>(page, `${prefix}/uploads/complete`, {
    reservationId: reservation.reservationId,
  });
}
async function clickPost(page: Page, button: string, path: string) {
  const response = page.waitForResponse(
    (result) =>
      result.url().endsWith(`/api/v1/${path}`) &&
      result.request().method() === "POST",
  );
  await page.getByRole("button", { name: button, exact: true }).click();
  return data<ApprovalDetail>(await response);
}
async function startFromUi(
  manager: Page,
  procurementId: string,
  proposals: ProposalDetail[],
  departmentHeadId: string,
  financeId: string,
  corrected = false,
) {
  await expect(
    manager.getByRole("heading", {
      name: "Prepare approval recommendation",
      exact: true,
    }),
  ).toBeVisible();
  for (const proposal of proposals)
    await manager
      .getByRole("checkbox", { name: new RegExp(proposal.code!) })
      .check();
  await manager
    .getByLabel(/^Recommended vendor/)
    .selectOption(proposals[0]!.id);
  await manager
    .getByLabel(/^Business justification/)
    .fill(
      corrected
        ? "Corrected implementation plan addresses the business review concern."
        : "Replace unsupported equipment with a supportable installation package.",
    );
  await manager
    .getByLabel(/^Factual comparison summary/)
    .fill(
      "Human assessment: both submitted offers include installation. Vendor A offers the lower total price; no AI ranking or compliance conclusion is asserted.",
    );
  await manager.getByLabel(/^Approval budget amount/).fill("20000.00");
  await manager.getByLabel(/^Budget currency code/).fill("EUR");
  await manager
    .getByLabel(/^Assigned Department Head/)
    .selectOption(departmentHeadId);
  await manager
    .getByLabel(/^Assigned Finance Approver/)
    .selectOption(financeId);
  await manager
    .getByRole("button", { name: "Review and start approval", exact: true })
    .click();
  await expect(
    manager
      .getByRole("dialog")
      .getByRole("heading", { name: "Confirm approval workflow", exact: true }),
  ).toBeVisible();
  const workflow = await clickPost(
    manager,
    "Confirm and start workflow",
    "approvals",
  );
  await expect(manager).toHaveURL(new RegExp(`/approvals/${workflow.id}$`));
  expect(workflow.procurementId).toBe(procurementId);
  expect(workflow.packet.authorship).toBe("HUMAN");
  expect(workflow.packet.shortlisted).toHaveLength(2);
  return workflow;
}
async function openDecision(page: Page, workflowId: string) {
  await page.goto(`/approvals/${workflowId}`);
  await page
    .getByRole("button", { name: "Review approval decision", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("heading", { name: "Confirm approval decision", exact: true }),
  ).toBeVisible();
}

test.describe("live assigned approval workflow", () => {
  test.describe.configure({ mode: "serial" });
  test.skip(
    process.env.LIVE_APPROVAL_TESTS !== "1",
    "Requires approved Release 7 migrations, production build and ignored internal/vendor demo fixtures.",
  );
  test.setTimeout(360_000);
  test("human packet, rejection/restart, assigned business and Finance decisions, pinned evidence and explicit selection", async ({
    browser,
  }) => {
    const contexts = await Promise.all(
      Array.from({ length: 5 }, () => browser.newContext()),
    );
    const [manager, head, finance, vendorA, vendorB] = await Promise.all(
      contexts.map((context) => context.newPage()),
    );
    const errors: string[] = [];
    for (const page of [manager!, head!, finance!, vendorA!, vendorB!]) {
      page.on("pageerror", () => errors.push("Browser runtime error"));
      page.on("console", (message) => {
        if (message.type() === "error") {
          const path = new URL(message.location().url || page.url()).pathname;
          const status = message
            .text()
            .match(/Failed to load resource:.*?\b(\d{3})\b/)?.[1];
          errors.push(
            `Browser console error at ${path}: ${status ?? "application error"}`,
          );
        }
      });
    }
    try {
      await login(manager!, "ADMIN");
      await login(head!, "DEPARTMENT");
      await login(finance!, "FINANCE");
      const headIdentity = await get<{ user: { id: string } }>(
        head!,
        "auth/me",
      );
      const financeIdentity = await get<{ user: { id: string } }>(
        finance!,
        "auth/me",
      );
      const suffix = Date.now();
      const department = await post<{ id: string }>(manager!, "departments", {
        name: `Approval QA ${suffix}`,
        headUserId: headIdentity.user.id,
        userIds: [headIdentity.user.id],
      });
      let request = await post<ProcurementDetail>(head!, "procurements", {
        idempotencyKey: randomUUID(),
        title: `Approval sourcing ${suffix}`,
        description: "Supported workstation supply and installation",
        businessJustification: "Replace unsupported business equipment",
        estimatedBudget: "20000.00",
        requiredDeliveryDate: "2027-12-01",
        departmentId: department.id,
        requirements: ["Warranty and installation"],
        wizardStep: 5,
      });
      request = await post(head!, `procurements/${request.id}/actions`, {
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
            title: `Approval RFP ${suffix}`,
            submissionDeadline: "2027-11-30T12:00:00Z",
            sections: rfp.sections.map((section) => ({
              ...section,
              body: `Published ${section.key} requirements`,
              richText: null,
              aiGenerated: false,
            })),
            criteria: rfp.criteria,
            changeSummary: "Approval browser fixture",
            generatedByAi: false,
          },
        }),
      );
      const pdfResponse = await manager!.request.get(
        `/api/v1/rfps/${rfp.id}/export?format=pdf`,
      );
      expect(pdfResponse.status()).toBe(200);
      const pdf = await pdfResponse.body();
      rfp = await post(manager!, `rfps/${rfp.id}/actions`, {
        action: "publish",
        expectedRevision: rfp.revision,
      });
      const proposals: ProposalDetail[] = [];
      const files: DocumentSummary[] = [];
      const compliance: DocumentSummary[] = [];
      for (const [index, vendor] of [vendorA!, vendorB!].entries()) {
        const who = index === 0 ? "A" : "B";
        await post(vendor, "vendor/auth/login", {
          email: env(`VENDOR_${who}_EMAIL`),
          password: env(`VENDOR_${who}_PASSWORD`),
        });
        compliance.push(
          await upload(
            vendor,
            "vendor/documents",
            pdf,
            `approval-compliance-${who}-${suffix}.pdf`,
          ),
        );
        const invitation = await post<VendorInvitation>(
          manager!,
          `vendors/${env(`VENDOR_${who}_COMPANY_ID`)}/rfp-invitations`,
          { rfpId: rfp.id },
        );
        let proposal = await post<ProposalDetail>(vendor, "vendor/proposals", {
          invitationId: invitation.id,
          idempotencyKey: randomUUID(),
        });
        proposal = await data<ProposalDetail>(
          await vendor.request.put(`/api/v1/vendor/proposals/${proposal.id}`, {
            headers,
            data: {
              expectedRevision: proposal.revision,
              title: `Approval offer ${who} ${suffix}`,
              executiveSummary: `Vendor ${who} offer includes installation and warranty.`,
              proposedValue: index === 0 ? "18000.00" : "19000.00",
              currencyCode: "EUR",
              wizardStep: 5,
            },
          }),
        );
        files.push(
          await upload(
            vendor,
            `vendor/proposals/${proposal.id}/documents`,
            pdf,
            `approval-offer-${who}-${suffix}.pdf`,
            { role: "PROPOSAL" },
          ),
        );
        proposals.push(
          await post(vendor, `vendor/proposals/${proposal.id}/submit`, {
            expectedRevision: proposal.revision,
            idempotencyKey: randomUUID(),
          }),
        );
      }
      rfp = await post(manager!, `rfps/${rfp.id}/actions`, {
        action: "close",
        expectedRevision: rfp.revision,
      });
      expect(rfp.status).toBe("CLOSED");

      await manager!.goto(`/approvals/new?procurementId=${request.id}`);
      let workflow = await startFromUi(
        manager!,
        request.id,
        proposals,
        headIdentity.user.id,
        financeIdentity.user.id,
      );
      expect(workflow.attemptNumber).toBe(1);
      const firstWorkflowId = workflow.id;
      const firstPacket = workflow.packet;
      const firstTask = workflow.tasks.find((task) => task.stepNumber === 1)!;
      expect(firstTask.assignedUserId).toBe(headIdentity.user.id);
      expect(
        workflow.tasks.some(
          (task) => task.stepNumber === 2 && task.status === "PENDING",
        ),
      ).toBe(false);
      expect(
        (
          await manager!.request.post(
            `/api/v1/approvals/${workflow.id}/decide`,
            {
              headers,
              data: {
                taskId: firstTask.id,
                expectedRevision: workflow.revision,
                idempotencyKey: randomUUID(),
                decision: "APPROVED",
              },
            },
          )
        ).status(),
      ).toBe(403);
      expect(
        (
          await finance!.request.post(
            `/api/v1/approvals/${workflow.id}/decide`,
            {
              headers,
              data: {
                taskId: firstTask.id,
                expectedRevision: workflow.revision,
                idempotencyKey: randomUUID(),
                decision: "APPROVED",
              },
            },
          )
        ).status(),
      ).toBe(403);
      expect([401, 403]).toContain(
        (
          await vendorA!.request.get(`/api/v1/approvals/${workflow.id}`)
        ).status(),
      );
      expect([403, 409]).toContain(
        (
          await manager!.request.post(
            `/api/v1/approvals/${workflow.id}/select`,
            {
              headers,
              data: {
                expectedRevision: workflow.revision,
                proposalId: proposals[0]!.id,
              },
            },
          )
        ).status(),
      );

      await openDecision(head!, workflow.id);
      await head!
        .getByRole("combobox", { name: /^Decision/ })
        .selectOption("REJECTED");
      await head!
        .getByRole("button", { name: "Confirm approval decision", exact: true })
        .click();
      await expect(
        head!.getByText("Enter the reason for rejection or re-evaluation.", {
          exact: true,
        }),
      ).toBeVisible();
      expect(
        (
          await head!.request.post(`/api/v1/approvals/${workflow.id}/decide`, {
            headers,
            data: {
              taskId: firstTask.id,
              expectedRevision: workflow.revision,
              idempotencyKey: randomUUID(),
              decision: "REJECTED",
            },
          })
        ).status(),
      ).toBe(400);
      expect(
        (await get<ApprovalDetail>(manager!, `approvals/${workflow.id}`))
          .status,
      ).toBe("IN_PROGRESS");
      await head!
        .getByLabel(/^Rejection \/ re-evaluation reason/)
        .fill("Provide a clearer implementation and business continuity plan.");
      workflow = await clickPost(
        head!,
        "Confirm approval decision",
        `approvals/${workflow.id}/decide`,
      );
      expect(workflow.status).toBe("REJECTED");
      await manager!.goto(`/approvals/${workflow.id}`);
      await manager!
        .getByRole("link", {
          name: "Prepare corrected recommendation",
          exact: true,
        })
        .click();
      workflow = await startFromUi(
        manager!,
        request.id,
        proposals,
        headIdentity.user.id,
        financeIdentity.user.id,
        true,
      );
      expect(workflow.id).not.toBe(firstWorkflowId);
      expect(workflow.attemptNumber).toBe(2);
      await expect(
        manager!.getByRole("heading", {
          name: "Human-authored recommendation package",
          exact: true,
        }),
      ).toBeVisible();
      await manager!.screenshot({
        path: `${evidence}/release-7-human-recommendation.png`,
        fullPage: true,
      });
      const previous = await get<ApprovalDetail>(
        manager!,
        `approvals/${firstWorkflowId}`,
      );
      expect(previous.status).toBe("REJECTED");
      expect(previous.packet).toEqual(firstPacket);
      expect(
        previous.tasks.find((task) => task.stepNumber === 1)!.comments,
      ).toBe("Provide a clearer implementation and business continuity plan.");

      await head!.goto("/dashboard");
      const pendingApprovals = head!.getByRole("region", {
        name: "Your pending approvals",
        exact: true,
      });
      await expect(
        pendingApprovals.getByRole("link", { name: new RegExp(workflow.code) }),
      ).toBeVisible();
      await pendingApprovals
        .getByRole("link", { name: new RegExp(workflow.code) })
        .click();
      await expect(head!).toHaveURL(new RegExp(`/approvals/${workflow.id}$`));

      await head!.goto("/approvals");
      await head!.getByLabel("Search approvals").fill(workflow.code);
      await head!
        .getByRole("link", { name: new RegExp(workflow.code) })
        .click();
      await head!.getByRole("tab", { name: "Documents", exact: true }).click();
      const pinnedBefore = await get<DocumentSummary[]>(
        head!,
        `approvals/${workflow.id}/documents?pageSize=100`,
      );
      const pinnedFile = pinnedBefore.find((file) => file.id === files[0]!.id)!;
      expect(pinnedFile.versionId).toBeTruthy();
      expect(
        pinnedBefore.some(
          (file) => file.id === compliance[0]!.id && file.versionNumber === 1,
        ),
      ).toBe(true);
      await head!
        .getByPlaceholder("Search by name or document code")
        .fill(files[0]!.fileName);
      await head!
        .getByRole("button", { name: files[0]!.fileName, exact: true })
        .click();
      await expect(
        head!.getByRole("dialog").getByText(/^Page 1 of [1-9]\d*$/),
      ).toBeVisible({ timeout: 60_000 });
      await expect(head!.getByRole("dialog").getByRole("status")).toHaveCount(
        0,
      );
      await expect(head!.getByRole("dialog").getByRole("alert")).toHaveCount(0);
      await expect(head!.getByRole("dialog").locator("canvas")).toBeVisible();
      await head!.screenshot({
        path: `${evidence}/release-7-assigned-evidence.png`,
        fullPage: true,
      });
      await head!
        .getByRole("button", { name: "Close panel", exact: true })
        .click();
      expect(
        (
          await head!.request.get(`/api/v1/proposals/${proposals[0]!.id}`)
        ).status(),
      ).toBe(403);
      await upload(
        vendorA!,
        "vendor/documents",
        Buffer.concat([
          pdf,
          Buffer.from("\n% New compliance version after workflow start\n"),
        ]),
        `approval-compliance-A-${suffix}-v2.pdf`,
        { documentId: compliance[0]!.id },
      );
      const pinnedAfter = await get<DocumentSummary[]>(
        head!,
        `approvals/${workflow.id}/documents?pageSize=100`,
      );
      const pins = (items: DocumentSummary[]) =>
        items
          .map((item) => ({
            id: item.id,
            versionId: item.versionId,
            versionNumber: item.versionNumber,
            fileName: item.fileName,
            fileSizeBytes: item.fileSizeBytes,
          }))
          .sort((a, b) => a.id.localeCompare(b.id));
      expect(pins(pinnedAfter)).toEqual(pins(pinnedBefore));
      const immutable = await head!.request.get(
        `/api/v1/approvals/${workflow.id}/documents/${pinnedFile.id}/content?versionId=${pinnedFile.versionId}`,
      );
      expect(immutable.status()).toBe(200);
      expect((await immutable.body()).equals(pdf)).toBe(true);

      await openDecision(head!, workflow.id);
      await head!
        .getByLabel("Decision comments", { exact: true })
        .fill("Corrected business continuity plan is acceptable.");
      let decisionBody: Record<string, unknown> | undefined;
      let duplicate: ApprovalDetail | undefined;
      await head!.route(
        `**/api/v1/approvals/${workflow.id}/decide`,
        async (route) => {
          decisionBody = route.request().postDataJSON() as Record<
            string,
            unknown
          >;
          const [original, repeated] = await Promise.all([
            route.fetch(),
            head!.request.post(route.request().url(), {
              headers,
              data: decisionBody,
            }),
          ]);
          duplicate = await data<ApprovalDetail>(repeated);
          await route.fulfill({ response: original });
        },
        { times: 1 },
      );
      workflow = await clickPost(
        head!,
        "Confirm approval decision",
        `approvals/${workflow.id}/decide`,
      );
      expect(duplicate!.id).toBe(workflow.id);
      expect(
        workflow.tasks.filter(
          (task) => task.stepNumber === 1 && task.decision === "APPROVED",
        ),
      ).toHaveLength(1);
      expect(
        workflow.tasks.filter(
          (task) => task.stepNumber === 2 && task.status === "PENDING",
        ),
      ).toHaveLength(1);
      const historyLength = workflow.history.length;
      const replays = await Promise.all(
        [0, 1].map(() =>
          post<ApprovalDetail>(
            head!,
            `approvals/${workflow.id}/decide`,
            decisionBody!,
          ),
        ),
      );
      for (const replay of replays)
        expect(replay.history).toHaveLength(historyLength);
      expect(workflow.status).toBe("IN_PROGRESS");
      expect(workflow.selectedProposalId).toBeNull();

      await openDecision(finance!, workflow.id);
      await finance!
        .getByLabel("Decision comments", { exact: true })
        .fill("The explicit EUR budget and proposal total are approved.");
      workflow = await clickPost(
        finance!,
        "Confirm approval decision",
        `approvals/${workflow.id}/decide`,
      );
      expect(workflow.status).toBe("APPROVED");
      expect(workflow.selectedProposalId).toBeNull();
      await expect(
        finance!.getByText("Awaiting explicit manager selection", {
          exact: true,
        }),
      ).toBeVisible();
      expect(
        (
          await head!.request.post(`/api/v1/approvals/${workflow.id}/select`, {
            headers,
            data: {
              expectedRevision: workflow.revision,
              proposalId: proposals[0]!.id,
            },
          })
        ).status(),
      ).toBe(403);
      await finance!.screenshot({
        path: `${evidence}/release-7-finance-approved.png`,
        fullPage: true,
      });
      await manager!.goto(`/approvals/${workflow.id}`);
      await expect(
        manager!.getByText("Awaiting explicit manager selection", {
          exact: true,
        }),
      ).toBeVisible();
      await manager!
        .getByRole("button", { name: "Select final vendor", exact: true })
        .click();
      await manager!
        .getByLabel(/^Final selected vendor/)
        .selectOption(proposals[0]!.id);
      await manager!
        .getByLabel("Selection comment", { exact: true })
        .fill(
          "Select the approved shortlisted offer after both assigned approvals.",
        );
      workflow = await clickPost(
        manager!,
        "Confirm final vendor selection",
        `approvals/${workflow.id}/select`,
      );
      expect(workflow.selectedProposalId).toBe(proposals[0]!.id);
      await expect(
        manager!.getByText("Vendor selected", { exact: true }),
      ).toBeVisible();
      await manager!.screenshot({
        path: `${evidence}/release-7-manager-selected.png`,
        fullPage: true,
      });
      expect(
        (await get<ApprovalDetail>(manager!, `approvals/${firstWorkflowId}`))
          .status,
      ).toBe("REJECTED");
      expect(errors).toEqual([]);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
    }
  });
});
