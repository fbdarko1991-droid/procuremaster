import { expect, test } from "@playwright/test";

test("startup is accessible at supported desktop widths", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await expect(page).toHaveTitle("ProcureMaster");
  await expect(
    page.getByRole("heading", {
      name: "Sign in to ProcureMaster",
      exact: true,
    }),
  ).toBeVisible();
  for (const width of [1920, 1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  }
  await page.screenshot({
    path: "test-results/startup-desktop.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("server-only credential sentinels never reach browser-delivered assets", async ({
  page,
}) => {
  const payloads: Promise<string>[] = [];
  page.on("response", (response) => {
    if (
      response.ok() &&
      response.url().startsWith("http://127.0.0.1:3000") &&
      (response.url().includes(".js") ||
        response.headers()["content-type"]?.includes("text/html"))
    ) {
      payloads.push(response.text());
    }
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const delivered = (await Promise.all(payloads)).join("\n");
  expect(delivered.length).toBeGreaterThan(0);
  expect(delivered).not.toContain("TEST_ONLY_PRIVATE_GEMINI_SENTINEL");
  expect(delivered).not.toContain("TEST_ONLY_PRIVATE_SUPABASE_SENTINEL");
});

test("unknown routes show a usable recovery path", async ({ page }) => {
  const response = await page.goto("/does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Return to ProcureMaster" }).click();
  await expect(page).toHaveURL("/login");
});

test("liveness endpoint returns standardized JSON and security headers", async ({
  request,
}) => {
  const response = await request.get("/api/v1/health");
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({
    success: true,
    data: { status: "ok" },
    meta: {},
  });
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["x-powered-by"]).toBeUndefined();
});
