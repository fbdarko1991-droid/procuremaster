import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { createClient } from "@supabase/supabase-js";

test.use({ trace: "off" });
test.describe("live document infrastructure", () => {
  test.skip(
    process.env.LIVE_DOCUMENT_TESTS !== "1",
    "Requires configured local demo credentials and applied document migration.",
  );
  test.setTimeout(240_000);
  async function login(page: Page, role = "ADMIN") {
    await page.goto("/login");
    await page
      .getByLabel("Work email")
      .fill(process.env[`DEMO_${role}_EMAIL`]!);
    await page
      .getByLabel(/^Password/)
      .fill(process.env[`DEMO_${role}_PASSWORD`]!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 90_000 });
  }
  async function upload(
    page: Page,
    name: string,
    mimeType: string,
    buffer: Buffer,
    version = false,
  ) {
    await page
      .getByRole("button", {
        name: version ? "New version" : "Upload document",
        exact: true,
      })
      .click();
    await page
      .getByLabel("Choose document")
      .setInputFiles({ name, mimeType, buffer });
    const reservation = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/v1/documents/uploads") &&
        response.request().method() === "POST",
    );
    const completion = page.waitForResponse((response) =>
      response.url().endsWith("/api/v1/documents/uploads/complete"),
    );
    await page.getByRole("button", { name: "Upload and save" }).click();
    const reserved = await reservation;
    expect(reserved.status()).toBe(200);
    const result = await completion;
    expect(result.status()).toBe(200);
    const document = (await result.json()).data as {
      id: string;
      versionNumber: number;
    };
    await expect(
      page.getByRole("dialog").getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    return {
      document,
      reservationId: (await reserved.json()).data.reservationId as string,
    };
  }
  test("upload, PDF preview, download, new version, retained original and idempotent completion", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/documents");
    const suffix = Date.now();
    const original = makePdf("Original procurement document");
    const name = `release3-${suffix}.pdf`;
    const first = await upload(page, name, "application/pdf", original);
    expect(first.document.versionNumber).toBe(1);
    await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible({
      timeout: 60_000,
    });
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download", exact: true }).click();
    expect((await download).suggestedFilename()).toBe(name);
    const second = await upload(
      page,
      `release3-${suffix}-v2.pdf`,
      "application/pdf",
      makePdf("Updated procurement document"),
      true,
    );
    expect(second.document.id).toBe(first.document.id);
    expect(second.document.versionNumber).toBe(2);
    await expect(page.getByRole("button", { name: /Version 1/ })).toBeVisible();
    await page.getByRole("button", { name: /Version 1/ }).click();
    const versions = await page.request.get(
      `/api/v1/documents/${first.document.id}/versions`,
    );
    const history = (await versions.json()).data as {
      id: string;
      versionNumber: number;
    }[];
    expect(history.map((version) => version.versionNumber)).toEqual([2, 1]);
    const historical = await page.request.get(
      `/api/v1/documents/${first.document.id}/content?versionId=${history[1]!.id}&disposition=download`,
    );
    expect(historical.status()).toBe(200);
    expect(await historical.body()).toEqual(original);
    const repeat = await page.request.post(
      "/api/v1/documents/uploads/complete",
      {
        headers: { Origin: "http://127.0.0.1:3000" },
        data: { reservationId: second.reservationId },
      },
    );
    expect(repeat.status()).toBe(200);
    expect((await repeat.json()).data.versionNumber).toBe(2);
    // Even a legitimate reader must not mint a reusable Storage URL outside the audited API.
    const sdk = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    try {
      const signedIn = await sdk.auth.signInWithPassword({
        email: process.env.DEMO_ADMIN_EMAIL!,
        password: process.env.DEMO_ADMIN_PASSWORD!,
      });
      expect(signedIn.error).toBeNull();
      const accessed = await sdk.rpc("document_access", {
        p_document_id: first.document.id,
        p_action: "VIEW",
      });
      expect(accessed.error).toBeNull();
      const stored = accessed.data as {
        storage_bucket: string;
        storage_path: string;
      };
      const direct = await sdk.storage
        .from(stored.storage_bucket)
        .download(stored.storage_path);
      expect(direct.error).toBeTruthy();
      const signed = await sdk.storage
        .from(stored.storage_bucket)
        .createSignedUrl(stored.storage_path, 3600);
      expect(signed.error).toBeTruthy();
      expect(signed.data).toBeNull();
    } finally {
      await sdk.auth.signOut({ scope: "local" });
    }
    await page.screenshot({
      path: "test-results/documents-viewer.png",
      fullPage: true,
    });
    await page.getByRole("button", { name: "Close panel" }).click();
    await page.getByLabel("Search documents").fill(`release3-${suffix}`);
    await expect(
      page.getByRole("button", {
        name: `View release3-${suffix}-v2.pdf`,
        exact: true,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: "test-results/documents-library.png",
      fullPage: true,
    });
  });
  test("DOCX, XLSX and PNG embedded previews render safe readable content", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/documents");
    const suffix = Date.now();
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    zip.file(
      "_rels/.rels",
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    zip.file(
      "word/document.xml",
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Release three readable Word content</w:t></w:r></w:p></w:body></w:document>',
    );
    await upload(
      page,
      `release3-${suffix}.docx`,
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      await zip.generateAsync({ type: "nodebuffer" }),
    );
    await expect(
      page.getByText("Release three readable Word content", { exact: false }),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Close panel" }).click();
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ["Vendor", "Spend"],
        ["Preview supplier", 1250],
      ]),
      "Spend",
    );
    await upload(
      page,
      `release3-${suffix}.xlsx`,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer,
    );
    await expect(
      page.getByRole("cell", { name: "Preview supplier", exact: true }),
    ).toBeVisible({ timeout: 60_000 });
    await page.getByRole("button", { name: "Close panel" }).click();
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD1sAAAAASUVORK5CYII=",
      "base64",
    );
    const imageName = `release3-${suffix}.png`;
    await upload(page, imageName, "image/png", png);
    await expect(page.getByRole("img", { name: imageName })).toBeVisible();
    expect(
      await page
        .getByRole("img", { name: imageName })
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    ).toBe(1);
  });
  test("ambiguous completion retries the same reservation without duplicate publication", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/documents");
    let reservations = 0;
    const completions: string[] = [];
    page.on("request", (request) => {
      if (
        request.url().endsWith("/api/v1/documents/uploads") &&
        request.method() === "POST"
      )
        reservations++;
      if (request.url().endsWith("/api/v1/documents/uploads/complete"))
        completions.push(
          (request.postDataJSON() as { reservationId: string }).reservationId,
        );
    });
    let first = true;
    await page.route("**/api/v1/documents/uploads/complete", async (route) => {
      if (!first) return route.continue();
      first = false;
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort("failed"); // Database committed; browser never received confirmation.
    });
    const name = `release3-retry-${Date.now()}.pdf`;
    await page
      .getByRole("button", { name: "Upload document", exact: true })
      .click();
    await page.getByLabel("Choose document").setInputFiles({
      name,
      mimeType: "application/pdf",
      buffer: makePdf("Retry original"),
    });
    await page.getByRole("button", { name: "Upload and save" }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible({
      timeout: 30_000,
    });
    await page
      .getByRole("button", { name: /Upload and save|Retry save/, exact: true })
      .click();
    await expect(
      page.getByRole("dialog").getByRole("heading", { name, exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    expect(reservations).toBe(1);
    expect(completions).toHaveLength(2);
    expect(completions[1]).toBe(completions[0]);
    const list = await page.request.get(
      `/api/v1/documents?search=${encodeURIComponent(name)}`,
    );
    expect((await list.json()).meta.totalRecords).toBe(1);
    await page.getByRole("button", { name: /Version 1/ }).click();
  });
  test("concurrent versions allocate unique numbers and invalid uploads stay quarantined", async ({
    page,
  }) => {
    await login(page);
    const suffix = Date.now();
    const headers = { Origin: "http://127.0.0.1:3000" };
    async function transfer(name: string, bytes: Buffer, documentId?: string) {
      const reserved = await page.request.post("/api/v1/documents/uploads", {
        headers,
        data: {
          fileName: name,
          mimeType: "application/pdf",
          fileSizeBytes: bytes.length,
          ...(documentId ? { documentId } : {}),
        },
      });
      expect(reserved.status()).toBe(200);
      const reservation = (await reserved.json()).data as {
        reservationId: string;
        uploadUrl: string;
      };
      const stored = await page.request.put(reservation.uploadUrl, {
        headers: { "Content-Type": "application/pdf", "x-upsert": "false" },
        data: bytes,
      });
      expect(stored.ok()).toBe(true);
      return page.request.post("/api/v1/documents/uploads/complete", {
        headers,
        data: { reservationId: reservation.reservationId },
      });
    }
    const original = await transfer(
      `release3-concurrent-${suffix}.pdf`,
      makePdf("Concurrency original"),
    );
    expect(original.status()).toBe(200);
    const document = (await original.json()).data as { id: string };
    const completed = await Promise.all([
      transfer(
        `release3-concurrent-${suffix}-a.pdf`,
        makePdf("Version A"),
        document.id,
      ),
      transfer(
        `release3-concurrent-${suffix}-b.pdf`,
        makePdf("Version B"),
        document.id,
      ),
    ]);
    expect(completed.map((response) => response.status())).toEqual([200, 200]);
    const results = await Promise.all(
      completed.map((response) => response.json()),
    );
    expect(results.map((result) => result.data.versionNumber).sort()).toEqual([
      2, 3,
    ]);
    const history = await page.request.get(
      `/api/v1/documents/${document.id}/versions`,
    );
    expect(
      (await history.json()).data.map(
        (version: { versionNumber: number }) => version.versionNumber,
      ),
    ).toEqual([3, 2, 1]);
    const invalidName = `release3-invalid-${suffix}.pdf`;
    const invalid = await transfer(
      invalidName,
      Buffer.from("This is not a PDF document."),
    );
    expect(invalid.status()).toBe(400);
    const invisible = await page.request.get(
      `/api/v1/documents?search=${encodeURIComponent(invalidName)}`,
    );
    expect((await invisible.json()).meta.totalRecords).toBe(0);
    const forged = await page.request.post("/api/v1/documents/uploads", {
      headers: { Origin: "https://other.example" },
      data: {
        fileName: "cross-origin.pdf",
        mimeType: "application/pdf",
        fileSizeBytes: 10,
      },
    });
    expect(forged.status()).toBe(403);
  });
  test("department identity cannot read documents, reserve uploads or open the document page", async ({
    page,
  }) => {
    await login(page, "DEPARTMENT");
    await expect(
      page.getByRole("link", { name: "Documents", exact: true }),
    ).toHaveCount(0);
    expect((await page.request.get("/api/v1/documents")).status()).toBe(403);
    expect(
      (
        await page.request.post("/api/v1/documents/uploads", {
          headers: { Origin: "http://127.0.0.1:3000" },
          data: {
            fileName: "forged.pdf",
            mimeType: "application/pdf",
            fileSizeBytes: 10,
          },
        })
      ).status(),
    ).toBe(403);
    expect((await page.goto("/documents"))?.status()).toBe(403);
  });
});

function makePdf(text: string): Buffer {
  const stream = `BT /F1 18 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body);
}
