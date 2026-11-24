import type { ConsoleMessage, Page } from "@playwright/test";
import { expect, STAFF, test } from "./fake-backend";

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
 * Runs against the fake backend: the tracked `.env` points at the live
 * database, and no test may reach it.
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

test.describe("the old dashboard", () => {
  test.describe("signed in", () => {
    test.use({ signedIn: true });

    test("still opens", async ({ page, backend }) => {
      backend.allowOldDashboard();
      const errors = collectPageErrors(page);

      await page.goto("/dashboard");

      await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
      await expect(page.getByText(STAFF.name).first()).toBeVisible();
      await expect(page.locator('a[href^="/v2"]')).toHaveCount(0);

      expect(errors).toEqual([]);
    });
  });

  test("opens from the sign-in form", async ({ page, backend }) => {
    backend.allowOldDashboard();

    await page.goto("/login");
    await page.getByLabel("Email").fill(STAFF.email);
    await page.getByLabel("Password").fill("wrong");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Invalid login credentials").first()).toBeVisible();

    await page.getByLabel("Password").fill(STAFF.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1, name: "Welcome back" })).toBeVisible();
  });
});
