// A teammate's own account: agency Settings, Account.
import { expect, pageHeading, section, test, toasted } from "./helpers";

test("A teammate changes their name and their password in Account", async ({ page, shot }) => {
  await page.goto("/v2/dashboard");
  const sidebar = page.getByRole("complementary");
  await sidebar.getByRole("link", { name: /^S Stefan/ }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/account$/);
  await expect(pageHeading(page)).toHaveText("Settings");
  const name = page.getByRole("textbox", { name: "Name" });
  await expect(name).toHaveValue("Stefan");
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
});

test("A teammate changes their email in Account and the team list shows the new one", async ({ page, shot }) => {
  await page.goto("/v2/settings/account");
  const email = page.getByRole("textbox", { name: "Email" });
  await expect(email).toHaveValue("stefan@tallgrassmarketingco.com");
  await shot("account");

  await email.fill("stefan.marsh@tallgrassmarketingco.com");
  await expect(page.getByText("If you change it, we send a confirmation link to the new address first.")).toBeVisible();
  await shot("email-typed");
  await page.getByRole("button", { name: "Save account" }).click();
  await toasted(page, "Account saved");
  await expect(email).toHaveValue("stefan.marsh@tallgrassmarketingco.com");
  await shot("email-saved");

  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Team" }).click();
  const you = section(page, "Teammates").getByRole("row").filter({ hasText: "(you)" });
  await expect(you).toContainText("stefan.marsh@tallgrassmarketingco.com");
  await you.scrollIntoViewIfNeeded();
  await shot("team-shows-new-email");
});
