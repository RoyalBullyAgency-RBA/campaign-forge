import type { Page } from "@playwright/test";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

async function request(page: Page, email: string) {
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue(email);
}
async function send(page: Page) {
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(pageHeading(page)).toHaveText("Check your email");
  await expect(
    page.getByText(
      "If you have an account with this email, we’ve sent you a link to reset your password.",
    ),
  ).toBeVisible();
}
test("A teammate resets a forgotten password by email and arrives signed in", async ({
  page,
  shot,
  context,
}) => {
  const me = await newTeammate("Priya Nair", "member");
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Forgot password?" })).toBeEnabled();
  await shot("sign-in");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await page.getByRole("textbox", { name: "Email" }).fill(me.email);
  await shot("request-link");
  await send(page);
  await shot("check-email");

  // Prototype only. A stand-in email link and session show the real dashboard.
  await page.goto("/sign-in?recovery=reset");
  await expect(pageHeading(page)).toHaveText("Set a new password");
  await page.getByLabel("New password").fill(me.password);
  await shot("new-password");
  const session = await context.newPage();
  await session.goto("/sign-in");
  await signIn(session, me);
  await expect(pageHeading(session)).toHaveText("Dashboard");
  await session.close();
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(page.getByRole("link", { name: /Priya Nair/ })).toBeVisible();
  await shot("signed-in");
});

test("Someone who enters an unknown email sees the same reset instructions", async ({
  page,
  shot,
}) => {
  await request(page, "sam@example.test");
  await shot("unknown-email");
  await send(page);
  await shot("same-instructions");
  await page.getByRole("button", { name: "Try another email" }).click();
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("sam@example.test");
  await shot("try-again");
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(pageHeading(page)).toHaveText("Sign in");
  await shot("back-to-sign-in");
});

test("A teammate with an unusable reset link can request a new one", async ({ page, shot }) => {
  await page.goto("/sign-in?recovery=expired");
  await expect(pageHeading(page)).toHaveText("This reset link no longer works");
  await expect(page.getByRole("button", { name: "Request a new link" })).toBeEnabled();
  await shot("unusable-link");
  await page.getByRole("button", { name: "Request a new link" }).click();
  await expect(pageHeading(page)).toHaveText("Reset your password");
  await shot("request-again");
});
