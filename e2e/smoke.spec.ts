import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

/**
 * Smoke test. The `pageerror` listener names the cause when the app fails to
 * mount, for example when the Supabase env vars are missing at build time.
 *
 * Runs against the live database, so it must not write.
 */
function collectPageErrors(page: Page) {
  const errors: string[] = [];

  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });

  return errors;
}

test.describe("sign-in page", () => {
  test("renders without throwing at module scope", async ({ page }) => {
    const errors = collectPageErrors(page);

    await page.goto("/login");

    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("is where an unauthenticated visitor lands from the root", async ({ page }) => {
    const errors = collectPageErrors(page);

    await page.goto("/");

    // "/" redirects to /dashboard, which ProtectedRoute bounces to /login
    // for a visitor with no session.
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

    expect(errors).toEqual([]);
  });
});
