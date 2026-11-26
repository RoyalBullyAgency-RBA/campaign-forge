import type { Page } from "@playwright/test";
import { PASSWORD } from "./fake/auth";
import { FAKE_SESSION_KEY } from "./fake/host";
import { expect, failedRequest, test, toast } from "./test";

async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("signing in leads to the dashboard", async ({ page, user }) => {
  await page.goto("/login");
  await fillSignIn(page, user.email, PASSWORD);
  await expect(toast(page, "Signed in successfully")).toBeVisible();
  await expect(page).toHaveURL(/[/]dashboard$/);
  await expect(page.getByRole("heading", { name: "Welcome back, Ada" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome back, Ada" })).toBeVisible();
});

test("signing in with the wrong password says so and stays", async ({ consoleErrors, page, user }) => {
  consoleErrors.push(failedRequest(400, "Bad Request"));
  await page.goto("/login");
  await fillSignIn(page, user.email, "wrong");
  await expect(toast(page, "Invalid login credentials")).toBeVisible();
  await expect(page).toHaveURL(/[/]login$/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
});

test("signing in goes on to where the visitor was headed", async ({ page, user }) => {
  await page.goto("/login?redirect=%2Fsettings");
  await fillSignIn(page, user.email, PASSWORD);
  await expect(page).toHaveURL(/[/]settings$/);
});

test("a signed-in visitor skips the sign-in page", async ({ app }) => {
  await app.goto("/login");
  await expect(app).toHaveURL(/[/]dashboard$/);
});

test("signing out leads to the sign-in page and ends the session", async ({ app, backend }) => {
  await app.goto("/dashboard");
  // What the dashboard asks for as it opens would go out signed out, and the fake does not know it.
  await expect(app.getByRole("heading", { name: "Welcome back, Ada" })).toBeVisible();
  await backend.settle();
  await app.getByRole("button", { name: "Sign out" }).click();
  await expect(toast(app, "Signed out")).toBeVisible();
  await expect(app).toHaveURL(/[/]login$/);
  expect(await app.evaluate((key) => localStorage.getItem(key), FAKE_SESSION_KEY)).toBeNull();

  await app.goto("/dashboard");
  await expect(app).toHaveURL(/[/]login$/);
});

test("signing up asks to confirm the email, and not before", async ({ backend, consoleErrors, page }) => {
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Grace Hopper");
  await page.getByLabel("Email").fill("grace@example.com");
  await page.getByLabel("Password").fill("compilers!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("grace@example.com")).toBeVisible();
  expect(backend.auth.isConfirmed("grace@example.com")).toBe(false);
  expect(backend.db.one("profiles", { email: "grace@example.com" })).toMatchObject({
    full_name: "Grace Hopper",
    role: "user",
  });

  consoleErrors.push(failedRequest(400, "Bad Request"));
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await fillSignIn(page, "grace@example.com", "compilers!");
  await expect(toast(page, "Email not confirmed")).toBeVisible();
});

test("a password reset is asked for by email", async ({ backend, baseURL, page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText("ada@example.com")).toBeVisible();
  const redirectTo = `${baseURL ?? ""}/reset-password`;
  expect(backend.auth.recoveries).toEqual([{ email: "ada@example.com", redirectTo }]);
});

test("the link in a password reset email sets a new password", async ({ backend, page, user }) => {
  const { access_token, refresh_token, expires_in } = backend.auth.session(user.id);
  const hash = new URLSearchParams({
    access_token: String(access_token),
    refresh_token: String(refresh_token),
    expires_in: String(expires_in),
    token_type: "bearer",
    type: "recovery",
  });
  await page.goto(`/reset-password#${hash.toString()}`);
  await expect(page.getByText("Enter your new password below")).toBeVisible();
  await page.getByLabel("New password").fill("another password");
  await page.getByLabel("Confirm password").fill("not the same");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(toast(page, "Passwords do not match")).toBeVisible();

  await page.getByLabel("Confirm password").fill("another password");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(toast(page, "Password updated successfully")).toBeVisible();
  await expect(page).toHaveURL(/[/]dashboard$/);
  expect(backend.auth.hasPassword(user.email, "another password")).toBe(true);
});

test("in maintenance nobody can sign in, and a user who is signed in is kept out", async ({ app, backend }) => {
  backend.db.insert("app_settings", { key: "maintenance_mode", value: true });
  await app.goto("/campaigns");
  await expect(app.getByRole("heading", { name: "Maintenance Mode" })).toBeVisible();
  await app.getByRole("button", { name: "Sign out" }).click();
  await expect(app).toHaveURL(/[/]login$/);
  await expect(app.getByText("The app is temporarily offline for maintenance.")).toBeVisible();
  await expect(app.getByRole("button", { name: "Sign in" })).toBeDisabled();
});

test("in maintenance an admin still gets in", async ({ app, backend, user }) => {
  backend.db.update("profiles", { id: user.id }, { role: "admin" });
  backend.db.insert("app_settings", { key: "maintenance_mode", value: true });
  await app.goto("/campaigns");
  await expect(app.getByRole("heading", { name: "Campaigns", exact: true })).toBeVisible();
});
