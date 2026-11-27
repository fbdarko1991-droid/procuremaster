import { expect, test } from "@playwright/test";

const id = "c6411d95-6524-4dbf-a3d5-7af1d7a0c907";

test("internal and vendor discussion endpoints require their portal session", async ({
  request,
}) => {
  for (const prefix of [
    "/api/v1/communication",
    "/api/v1/vendor/communication",
  ]) {
    for (const path of [
      `/records/CONTRACT/${id}/threads`,
      `/threads/${id}/messages/${id}/attachments/${id}/content`,
    ]) {
      const response = await request.get(prefix + path);
      expect(response.status()).toBe(401);
      expect(response.headers()["cache-control"]).toBe("no-store");
      expect(await response.json()).toMatchObject({
        success: false,
        error: { code: "UNAUTHORIZED" },
      });
    }
  }
});

test("the activity page and vendor inbox use their own login boundaries", async ({
  page,
}) => {
  await page.goto("/activity");
  await expect(page).toHaveURL((url) => url.pathname === "/login");
  await page.goto("/vendor/notifications");
  await expect(page).toHaveURL((url) => url.pathname === "/vendor/login");
});
