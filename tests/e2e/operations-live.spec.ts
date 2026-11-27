import { test, expect, type Page, type APIResponse } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { jsPDF } from "jspdf";
import type {
  ContractDetail,
  EligibleProcurement,
  PurchaseOrderDetail,
  InvoiceDetail,
} from "../../src/types/operations";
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
async function data<T>(r: APIResponse): Promise<T> {
  expect(r.status(), `HTTP ${new URL(r.url()).pathname}`).toBe(200);
  return (await r.json()).data as T;
}
async function get<T>(p: Page, path: string) {
  return data<T>(await p.request.get(`/api/v1/${path}`));
}
async function post<T>(p: Page, path: string, body: unknown) {
  return data<T>(
    await p.request.post(`/api/v1/${path}`, { headers, data: body }),
  );
}
async function login(p: Page, role: string) {
  await p.goto("/login");
  await p.getByLabel("Work email").fill(env(`DEMO_${role}_EMAIL`));
  await p.getByLabel(/^Password/).fill(env(`DEMO_${role}_PASSWORD`));
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(p).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
}
function pdf(label: string) {
  const document = new jsPDF();
  document.text(label, 20, 20);
  return Buffer.from(document.output("arraybuffer"));
}
async function upload(
  p: Page,
  path: string,
  bytes: Buffer,
  name: string,
  extra: Record<string, string> = {},
) {
  const r = await post<{ reservationId: string; uploadUrl: string }>(
    p,
    `${path}/uploads/reserve`,
    {
      fileName: name,
      mimeType: "application/pdf",
      fileSizeBytes: bytes.length,
      ...extra,
    },
  );
  expect(
    (
      await p.request.put(r.uploadUrl, {
        headers: { "Content-Type": "application/pdf" },
        data: bytes,
      })
    ).ok(),
  ).toBe(true);
  return post<DocumentSummary>(p, `${path}/uploads/complete`, {
    reservationId: r.reservationId,
  });
}
async function content(p: Page, path: string) {
  const r = await p.request.get(`/api/v1/${path}`);
  expect(r.status()).toBe(200);
  return r.body();
}
async function denied(p: Page, path: string) {
  expect([403, 404]).toContain(
    (await p.request.get(`/api/v1/${path}`)).status(),
  );
}

test.describe("live Release 9 operations", () => {
  test.skip(
    process.env.LIVE_OPERATIONS_TESTS !== "1",
    "Requires reviewed R8/R9 migrations, fresh production server and ignored demo credentials.",
  );
  test.setTimeout(360_000);
  test("selected QA procurement, signed contract, immutable issued files, amendment acknowledgments and invoice tracking", async ({
    browser,
  }) => {
    const contexts = await Promise.all(
      Array.from({ length: 5 }, () => browser.newContext()),
    );
    const [pm, vendorA, vendorB, finance, head] = await Promise.all(
      contexts.map((c) => c.newPage()),
    );
    try {
      await login(pm!, "PM");
      const choices = await get<{ items: EligibleProcurement[] }>(
        pm!,
        "contracts/eligible?page=1&pageSize=100",
      );
      const selected = choices.items.find(
        (x) =>
          /approval|qa|release.?7/i.test(`${x.title} ${x.procurementCode}`) &&
          [env("VENDOR_A_COMPANY_ID"), env("VENDOR_B_COMPANY_ID")].includes(
            x.vendorId,
          ),
      );
      expect(
        selected,
        "An unused approved-selected QA procurement for one of the demo vendors is required",
      ).toBeTruthy();
      const suffix = randomUUID().slice(0, 8),
        today = new Date().toISOString().slice(0, 10),
        end = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
      let contract = await post<ContractDetail>(pm!, "contracts", {
        procurementId: selected!.procurementId,
        title: `QA R9 contract ${suffix}`,
        value: selected!.value,
        currencyCode: selected!.currencyCode,
        startDate: today,
        endDate: end,
        idempotencyKey: randomUUID(),
      });
      const own =
          selected!.vendorId === env("VENDOR_A_COMPANY_ID")
            ? vendorA!
            : vendorB!,
        other = own === vendorA ? vendorB! : vendorA!;
      for (const [page, who] of [
        [vendorA!, "A"],
        [vendorB!, "B"],
      ] as const)
        await post(page, "vendor/auth/login", {
          email: env(`VENDOR_${who}_EMAIL`),
          password: env(`VENDOR_${who}_PASSWORD`),
        });
      const signed = pdf(`Synthetic externally signed contract QA ${suffix}`);
      await upload(
        pm!,
        `contracts/${contract.id}/documents`,
        signed,
        `signed-${suffix}.pdf`,
        { documentType: "SIGNED_CONTRACT" },
      );
      contract = await get(pm!, `contracts/${contract.id}`);
      contract = await post(pm!, `contracts/${contract.id}/transition`, {
        expectedRevision: contract.revision,
        action: "pending_signature",
      });
      contract = await post(pm!, `contracts/${contract.id}/transition`, {
        expectedRevision: contract.revision,
        action: "activate",
        signedAt: new Date().toISOString(),
      });
      expect(contract.status).toBe("ACTIVE");
      let po = await post<PurchaseOrderDetail>(pm!, "purchase-orders", {
        contractId: contract.id,
        title: `QA R9 issued order ${suffix}`,
        value: "1234.56",
        currencyCode: contract.currencyCode,
        idempotencyKey: randomUUID(),
      });
      await denied(own, `vendor/purchase-orders/${po.id}`);
      const first = pdf(`QA original PO attachment ${suffix}`),
        second = pdf(`QA amended PO attachment ${suffix}`);
      const doc = await upload(
        pm!,
        `purchase-orders/${po.id}/documents`,
        first,
        `po-${suffix}.pdf`,
        { documentType: "PO_DOCUMENT" },
      );
      po = await get(pm!, `purchase-orders/${po.id}`);
      po = await post(pm!, `purchase-orders/${po.id}/issue`, {
        expectedRevision: po.revision,
        idempotencyKey: randomUUID(),
      });
      expect(po.publishedVersion).toBe(1);
      await denied(other, `vendor/purchase-orders/${po.id}`);
      await own.goto(`/vendor/purchase-orders/${po.id}`);
      await expect(
        own.getByRole("heading", {
          name: `${po.code} · ${po.title}`,
          exact: true,
        }),
      ).toBeVisible();
      await own
        .getByLabel("Acknowledgment notes")
        .fill("QA version one received");
      await own
        .getByRole("button", { name: "Acknowledge version 1", exact: true })
        .click();
      await expect
        .poll(
          async () =>
            (await get<PurchaseOrderDetail>(pm!, `purchase-orders/${po.id}`))
              .status,
        )
        .toBe("ACKNOWLEDGED");
      expect(
        (
          await content(
            own,
            `vendor/purchase-orders/${po.id}/documents/${doc.id}/content`,
          )
        ).equals(first),
      ).toBe(true);
      po = await get(pm!, `purchase-orders/${po.id}`);
      po = await post(pm!, `purchase-orders/${po.id}/amend`, {
        expectedRevision: po.revision,
        reason: "QA changed delivery scope",
        title: `QA amended order ${suffix}`,
        value: "1400.01",
        idempotencyKey: randomUUID(),
      });
      await upload(
        pm!,
        `purchase-orders/${po.id}/documents`,
        second,
        `po-${suffix}-v2.pdf`,
        { documentId: doc.id, documentType: "PO_DOCUMENT" },
      );
      const unpublished = await get<PurchaseOrderDetail>(
        own,
        `vendor/purchase-orders/${po.id}`,
      );
      expect(unpublished.title).not.toBe(po.title);
      expect(unpublished.value).toBe("1234.56");
      expect(unpublished.publishedVersion).toBe(1);
      expect(
        (
          await content(
            own,
            `vendor/purchase-orders/${po.id}/documents/${doc.id}/content`,
          )
        ).equals(first),
      ).toBe(true);
      const versions = await get<DocumentVersion[]>(
        pm!,
        `purchase-orders/${po.id}/documents/${doc.id}/versions`,
      );
      expect(versions.length).toBe(2);
      const v1 = versions.find((v) => v.versionNumber === 1)!;
      expect(
        (
          await content(
            pm!,
            `purchase-orders/${po.id}/documents/${doc.id}/content?versionId=${v1.id}`,
          )
        ).equals(first),
      ).toBe(true);
      po = await get(pm!, `purchase-orders/${po.id}`);
      po = await post(pm!, `purchase-orders/${po.id}/issue`, {
        expectedRevision: po.revision,
        idempotencyKey: randomUUID(),
      });
      expect(po.publishedVersion).toBe(2);
      expect(po.status).toBe("ISSUED");
      expect(
        (
          await content(
            own,
            `vendor/purchase-orders/${po.id}/documents/${doc.id}/content`,
          )
        ).equals(second),
      ).toBe(true);
      await own.reload();
      await expect(
        own.getByRole("button", { name: "Acknowledge version 2", exact: true }),
      ).toBeVisible();
      await own
        .getByRole("button", { name: "Acknowledge version 2", exact: true })
        .click();
      await expect
        .poll(
          async () =>
            (await get<PurchaseOrderDetail>(pm!, `purchase-orders/${po.id}`))
              .status,
        )
        .toBe("ACKNOWLEDGED");
      let invoice = await post<InvoiceDetail>(own, "vendor/invoices", {
        purchaseOrderId: po.id,
        invoiceNumber: `QA-R9-${suffix}`,
        value: "1400.01",
        invoiceDate: today,
        idempotencyKey: randomUUID(),
      });
      const invoiceBytes = pdf(`Synthetic vendor invoice ${suffix}`),
        invoiceDoc = await upload(
          own,
          `vendor/invoices/${invoice.id}/documents`,
          invoiceBytes,
          `invoice-${suffix}.pdf`,
          { documentType: "INVOICE_DOCUMENT" },
        );
      expect(
        (
          await content(
            pm!,
            `invoices/${invoice.id}/documents/${invoiceDoc.id}/content`,
          )
        ).equals(invoiceBytes),
      ).toBe(true);
      await denied(other, `vendor/invoices/${invoice.id}`);
      invoice = await get(pm!, `invoices/${invoice.id}`);
      invoice = await post(pm!, `invoices/${invoice.id}/status`, {
        expectedRevision: invoice.revision,
        status: "UNDER_REVIEW",
        reason: "QA document received, tracking only",
      });
      expect(invoice.status).toBe("UNDER_REVIEW");
      expect(invoice.history.length).toBeGreaterThan(1);
      await pm!.goto(`/invoices/${invoice.id}`);
      await expect(
        pm!.getByRole("heading", { name: "Invoice tracking", exact: true }),
      ).toBeVisible();
      await pm!.screenshot({
        path: `${evidence}/release-9-invoice.png`,
        fullPage: true,
      });
      await login(finance!, "FINANCE");
      await get(finance!, `invoices/${invoice.id}`);
      expect([403, 404]).toContain(
        (
          await finance!.request.post(`/api/v1/invoices/${invoice.id}/status`, {
            headers,
            data: { expectedRevision: invoice.revision, status: "PAID" },
          })
        ).status(),
      );
      await login(head!, "DH");
      const list = await get<{ items: ContractDetail[] }>(
        head!,
        "contracts?page=1&pageSize=100",
      );
      if (!list.items.some((c) => c.id === contract.id))
        await denied(head!, `contracts/${contract.id}`);
      po = await get(pm!, `purchase-orders/${po.id}`);
      expect(po.versions.filter((v) => v.acknowledgedAt).length).toBe(2);
    } finally {
      await Promise.all(contexts.map((c) => c.close()));
    }
  });
});
