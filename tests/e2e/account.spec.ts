// A teammate's own account: agency Settings, Account.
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
  await expect(section(page, "Account")).toContainText(me.email);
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
