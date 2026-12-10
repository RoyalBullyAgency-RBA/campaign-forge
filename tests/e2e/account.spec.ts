// A teammate's own account: agency Settings, Account.
import { randomUUID } from "node:crypto";

import { onlyEmailTo } from "../support/mailbox";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, section, signIn, toasted } from "./steps";

test("A teammate changes their name and their password in Account", async ({ page, shot }) => {
  const me = await newTeammate("Stefan", "owner", "old-password-1");
  await page.goto("/");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  const sidebar = page.getByRole("complementary");
  await sidebar.getByRole("link", { name: /Stefan/ }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(pageHeading(page)).toHaveText("Settings");
  const name = page.getByRole("textbox", { name: "Name" });
  await expect(name).toHaveValue("Stefan");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue(me.email);
  await shot("account");

  await name.fill("Stefan Marsh");
  const save = page.getByRole("button", { name: "Save account" });
  await expect(save).toBeEnabled();
  await shot("name-typed");
  await save.click();
  await toasted(page, "Account saved");
  await expect(sidebar.getByRole("link", { name: /Stefan Marsh/ })).toBeVisible();
  await expect(save).toBeDisabled();
  await shot("name-saved");

  const password = section(page, "Password");
  const change = password.getByRole("button", { name: "Change password" });
  await expect(change).toBeDisabled();
  await page.getByLabel("Current password").fill("old-password-1");
  await page.getByLabel("New password").fill("short");
  await expect(change).toBeDisabled();
  await page.getByLabel("New password").fill("a-new-password-22");
  await expect(change).toBeEnabled();
  await password.scrollIntoViewIfNeeded();
  await shot("password-typed");
  await change.click();
  await toasted(page, "Password changed");
  await expect(page.getByLabel("Current password")).toHaveValue("");
  await expect(page.getByLabel("New password")).toHaveValue("");
  await expect(change).toBeDisabled();
  await shot("password-changed");

  // Still signed in after the change: the page comes back as it was.
  await page.reload();
  await expect(pageHeading(page)).toHaveText("Settings");
  await expect(sidebar.getByRole("link", { name: /Stefan Marsh/ })).toBeVisible();

  // The next sign-in takes the new password, and no longer the old one.
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, me, "old-password-1");
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await expect(page).toHaveURL(/\/sign-in/);
  await shot("old-password-refused");
  await signIn(page, me, "a-new-password-22");
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(sidebar.getByRole("link", { name: /Stefan Marsh/ })).toBeVisible();
  await shot("signed-in-with-new-password");
});

test("A teammate changes their email in Account and the team list shows the new one", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "owner");
  const next = `${randomUUID()}@test.local`;
  await page.goto("/settings/account");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Settings");
  const account = section(page, "Account");
  const email = page.getByRole("textbox", { name: "Email" });
  await expect(email).toHaveValue(me.email);
  await expect(account).toContainText(
    "If you change it, we send a confirmation link to the new address first.",
  );
  await shot("account");

  await email.fill(next);
  const save = page.getByRole("button", { name: "Save account" });
  await expect(save).toBeEnabled();
  await shot("email-typed");
  await save.click();
  await toasted(page, "Account saved");
  await expect(email).toHaveValue(next);
  await expect(account).toContainText(
    `We sent a link to ${next}. Until it's opened, you sign in with ${me.email}.`,
  );
  await expect(save).toBeDisabled();
  await shot("email-saved");

  // Until the link is opened, the team list shows the old email, and sign-in takes it.
  const sections = page.getByRole("navigation", { name: "Sections" });
  await sections.getByRole("link", { name: "Team" }).click();
  const you = section(page, "Teammates").getByRole("row").filter({ hasText: "(you)" });
  await expect(you).toContainText(me.email);
  await sections.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  // The email the auth server sent to the new address, opened and its link followed as the person
  // would in their mail: where the app asked the link to land is where it lands, back on Account.
  const sent = await onlyEmailTo(next);
  expect(sent.subject).toBe("Confirm your new email address");
  await page.setContent(sent.html);
  await page.getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(email).toHaveValue(next);
  await expect(account).toContainText(
    "If you change it, we send a confirmation link to the new address first.",
  );
  await shot("email-changed");

  await sections.getByRole("link", { name: "Team" }).click();
  await expect(you).toContainText(next);
  await expect(you).not.toContainText(me.email);
  await you.scrollIntoViewIfNeeded();
  await shot("team-shows-new-email");

  // Sign-in takes the new email, and no longer the old one.
  await sections.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, me);
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await signIn(page, { ...me, email: next });
  await expect(pageHeading(page)).toHaveText("Dashboard");
});

test("Saving an email with capital letters leaves no unsaved account changes", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "owner");
  const next = `stefan-${randomUUID()}@test.local`;
  await page.goto("/settings/account");
  await signIn(page, me);

  const account = section(page, "Account");
  await account.getByRole("textbox", { name: "Email" }).fill(next.toUpperCase());
  const save = account.getByRole("button", { name: "Save account" });
  await expect(save).toBeEnabled();
  await shot("email-typed-in-capitals");
  await save.click();
  await toasted(page, "Account saved");
  await expect(account).toContainText(`We sent a link to ${next}.`);
  await expect(save).toBeDisabled();
  await shot("email-saved-as-kept");
});
