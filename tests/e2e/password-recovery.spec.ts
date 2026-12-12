// A forgotten password: Forgot password? on Sign in, the link the auth server emails, and a new
// password chosen with it.
import type { Page, Response } from "@playwright/test";

import { given } from "../support/database";
import { onlyEmailTo } from "../support/mailbox";
import { accountWith, newTeammate, sessionOf } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

const SENT =
  "If you have an account with this email, we’ve sent you a link to reset your password.";

/** What the server answered a request for a reset link with, as anyone watching could see it. */
async function sendLink(page: Page): Promise<{ status: number; body: string }> {
  const answered = page.waitForResponse(
    (response: Response) =>
      response.request().method() === "POST" && response.url().includes("/_serverFn/"),
  );
  await page.getByRole("button", { name: "Send reset link" }).click();
  const response = await answered;
  await expect(pageHeading(page)).toHaveText("Check your email");
  await expect(page.getByText(SENT)).toBeVisible();
  return { status: response.status(), body: await response.text() };
}

/** Signs out from Account, where the button is. */
async function signOut(page: Page) {
  await page.goto("/settings/account");
  await expect(pageHeading(page)).toHaveText("Settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(pageHeading(page)).toHaveText("Sign in");
}

/** Follows the link in the one email sent to this address, as the person would in their mail. */
async function followEmailedLink(page: Page, address: string) {
  const sent = await onlyEmailTo(address);
  expect(sent.subject).toBe("Reset your password");
  await page.setContent(sent.html);
  await page.getByRole("link").click();
  await expect(page).toHaveURL(/\/reset-password/);
  return sent.html;
}

test("A teammate resets a forgotten password by email and arrives signed in", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Priya Nair", "member", "old-password-1");
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(me.email);
  await page.getByLabel("Password").fill("not-quite-it");
  await expect(page.getByRole("button", { name: "Forgot password?" })).toBeEnabled();
  await shot("sign-in");

  // The email typed is carried into the request; the password typed is not.
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue(me.email);
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await shot("request-link");
  await sendLink(page);
  await shot("check-email");

  const email = await followEmailedLink(page, me.email);
  await expect(pageHeading(page)).toHaveText("Set a new password");
  // The link's session is off the address once the page has it.
  await expect(page).toHaveURL(/\/reset-password$/);
  // Opening the link signed nobody in.
  const app = await page.context().newPage();
  await app.goto("/dashboard");
  await expect(app).toHaveURL(/\/sign-in/);
  await app.close();

  const password = page.getByLabel("New password");
  await password.fill("a-new-password-22");
  await shot("new-password");
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByRole("link", { name: /Priya Nair/ })).toBeVisible();
  await shot("signed-in");

  // Still signed in after a reload.
  await page.reload();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(sidebar.getByRole("link", { name: /Priya Nair/ })).toBeVisible();

  // The next sign-in takes the new password, and no longer the old one.
  await signOut(page);
  await signIn(page, me, "old-password-1");
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await signIn(page, me, "a-new-password-22");
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await signOut(page);

  // The link, used once, opens nothing again.
  await page.setContent(email);
  await page.getByRole("link").click();
  await expect(pageHeading(page)).toHaveText("This reset link no longer works");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("Someone who enters an unknown email sees the same reset instructions", async ({
  page,
  shot,
}) => {
  const teammate = await newTeammate("Priya Nair", "member");
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill("sam@example.test");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("sam@example.test");
  await shot("unknown-email");
  const unknown = await sendLink(page);
  await shot("same-instructions");

  await page.getByRole("button", { name: "Try another email" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("sam@example.test");
  await shot("try-again");

  // An address with an account, and each asked for again at once, are answered just the same.
  expect(await sendLink(page)).toEqual(unknown);
  for (const address of [teammate.email, teammate.email]) {
    await page.getByRole("button", { name: "Try another email" }).click();
    await page.getByRole("textbox", { name: "Email" }).fill(address);
    expect(await sendLink(page)).toEqual(unknown);
  }
  // Asking made no account.
  expect(await accountWith("sam@example.test")).toBe(false);

  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(pageHeading(page)).toHaveText("Sign in");
  await expect(page.getByLabel("Password")).toHaveValue("");
  await shot("back-to-sign-in");
});

test("A teammate with an unusable reset link can request a new one", async ({ page, shot }) => {
  const me = await newTeammate("Priya Nair", "member", "old-password-1");

  // A session from signing in with a password is no reset link, even put where one would be.
  const signedIn = await sessionOf(me);
  await page.goto(
    `/reset-password#access_token=${signedIn.access_token}&refresh_token=${signedIn.refresh_token}&type=recovery`,
  );
  await expect(pageHeading(page)).toHaveText("This reset link no longer works");
  await expect(page).toHaveURL(/\/reset-password$/);

  // A mistyped link, opened at the auth server as one from the email would be.
  const app = new URL(page.url());
  const link = new URL("/auth/v1/verify", given("LOCAL_SUPABASE_URL"));
  link.searchParams.set("token", "not-a-real-token");
  link.searchParams.set("type", "recovery");
  link.searchParams.set("redirect_to", `${app.origin}/reset-password`);
  await page.goto(link.href);
  await expect(pageHeading(page)).toHaveText("This reset link no longer works");
  await expect(page.getByRole("button", { name: "Request a new link" })).toBeEnabled();
  await expect(page.getByLabel("New password")).toHaveCount(0);
  await shot("unusable-link");

  await page.getByRole("button", { name: "Request a new link" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await page.getByRole("textbox", { name: "Email" }).fill(me.email);
  await shot("request-again");

  // The new link works. The server holds a new password to the rule Account does, whatever the
  // browser lets through.
  await sendLink(page);
  await followEmailedLink(page, me.email);
  await expect(pageHeading(page)).toHaveText("Set a new password");
  const password = page.getByLabel("New password");
  await password.evaluate((field) => field.removeAttribute("minlength"));
  await password.fill("short");
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
  await expect(pageHeading(page)).toHaveText("Set a new password");

  // A bad link opened after it says so, though this browser held the good one unused, and lets
  // go of the good one: on a shared browser, it may have been someone else's.
  await page.goto(link.href);
  await expect(pageHeading(page)).toHaveText("This reset link no longer works");
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.reload();
  await expect(pageHeading(page)).toHaveText("This reset link no longer works");
  await expect(page.getByLabel("New password")).toHaveCount(0);

  // Nothing above changed the password.
  await page.goto("/sign-in");
  await signIn(page, me, "old-password-1");
  await expect(pageHeading(page)).toHaveText("Dashboard");
});
