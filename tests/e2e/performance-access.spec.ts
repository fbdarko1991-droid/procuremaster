import { expect, test } from "@playwright/test";

test("Release 10 routes require an internal session", async ({
  page,
  request,
}) => {
  for (const route of ["/performance", "/renewals"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login/);
  }
  for (const route of ["/api/v1/performance/vendors", "/api/v1/renewals"]) {
    const response = await request.get(route);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toBe("no-store");
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: "UNAUTHORIZED" },
    });
  }
});
