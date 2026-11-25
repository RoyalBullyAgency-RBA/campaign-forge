import { expect, test } from "./test";

/**
 * The fixture names the cause when the app fails to mount, for example when
 * the Supabase env vars are missing at build time.
 */
test.describe("sign-in page", () => {
  test("renders without throwing at module scope", async ({ page }) => {
    await page.goto("/login");

    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
  });

  test("is where an unauthenticated visitor lands from the root", async ({ page }) => {
    await page.goto("/");

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
});
