import { expect, test } from "@playwright/test";

test("reports, saved downloads and the worker require their corresponding credentials", async ({
  page,
  request,
}) => {
  await page.goto("/reports");
  await expect(page).toHaveURL((url) => url.pathname === "/login");
  for (const path of [
    "/api/v1/reporting",
    "/api/v1/reporting/dashboard",
    "/api/v1/reporting/runs/6980345c-512f-4da0-89bd-3ef1f4c84b21/download",
    "/api/cron/reporting",
    "/api/cron/analytics",
  ]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(401);
    expect(response.headers()["cache-control"]).toBe("no-store");
  }
});
