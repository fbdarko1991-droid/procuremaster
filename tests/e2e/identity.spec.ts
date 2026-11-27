import { expect, test } from "@playwright/test";
test("unauthenticated workspace redirects to sign in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await expect(
    page.getByRole("heading", { name: "Sign in to ProcureMaster" }),
  ).toBeVisible();
});
test("sign in validates fields without calling the API", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/v1/auth/login", (route) => {
    calls++;
    return route.fulfill({
      status: 400,
      json: {
        success: false,
        error: { code: "BAD_INPUT", message: "Invalid input." },
      },
    });
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();
  expect(calls).toBe(0);
});
test("sign in shows API errors and supports retry", async ({ page }) => {
  await page.route("**/api/v1/auth/login", (route) =>
    route.fulfill({
      status: 401,
      json: {
        success: false,
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Email or password is incorrect.",
        },
      },
    }),
  );
  await page.goto("/login");
  await page.getByLabel("Work email").fill("person@example.com");
  await page
    .getByLabel("Password", { exact: false })
    .fill("Incorrect1!Password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Email or password is incorrect.",
  );
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeEnabled();
});
test("recovery uses generic confirmation", async ({ page }) => {
  await page.route("**/api/v1/auth/forgot-password", (route) =>
    route.fulfill({
      json: {
        success: true,
        data: { message: "If an account exists, a reset link has been sent." },
        meta: {},
      },
    }),
  );
  await page.goto("/forgot-password");
  await page.getByLabel("Work email").fill("unknown@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If an account exists for that email",
  );
  await expect(
    page.getByRole("link", { name: "Return to sign in" }),
  ).toHaveAttribute("href", "/login");
});
test("reset requires a strong matching password", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/v1/auth/reset-password", (route) => {
    calls++;
    return route.fulfill({ json: { success: true, data: {}, meta: {} } });
  });
  await page.goto("/reset-password");
  await page.getByLabel("New password", { exact: false }).first().fill("short");
  await page.getByLabel("Confirm new password").fill("different");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Passwords must match.")).toBeVisible();
  expect(calls).toBe(0);
  await page
    .getByLabel("New password", { exact: false })
    .first()
    .fill("StrongPassword123!");
  await page.getByLabel("Confirm new password").fill("StrongPassword123!");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/\/login\?password=updated/);
  await expect(page.getByRole("status")).toContainText(
    "Your password has been updated",
  );
});
