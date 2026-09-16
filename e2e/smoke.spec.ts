import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";

/**
 * The load-bearing smoke test.
 *
 * Its real job is the `pageerror` assertion. Issue #2 shipped a build where
 * `createClient` threw at module scope because `.env` was gitignored, so Vite
 * inlined `VITE_SUPABASE_URL` as `undefined`. React never mounted and every
 * route rendered blank. A spec that only asserted on markup would have caught
 * that too -- but the error listener is what names the cause instead of just
 * reporting an empty page.
 *
 * Read-only by design: there is no staging database (docs/adr/0003), so this
 * runs against live Lovable Cloud data and must not write to it.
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
