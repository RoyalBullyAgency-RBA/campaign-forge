import { expect, STAFF, test } from "./fake-backend";
import { expectNoSidewaysScroll, leaveDialog, PHONE, screenshots } from "./helpers";
import { expectNowhere } from "./v2-settings-secrets";

test.use({ signedIn: true });

test.beforeEach(async ({ page }) => {
  await page.goto("/v2/settings/account");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(STAFF.name);
});

test("Settings has Account, People and API keys and nothing more", async ({ page }) => {
  const tabs = page.getByRole("navigation", { name: "Settings" }).getByRole("link");
  await expect(tabs).toHaveText(["Account", "People", "API keys"]);
  await expect(page.getByText("saves nothing")).toBeVisible();
  for (const tab of ["People", "API keys"]) {
    await tabs.filter({ hasText: tab }).click();
    await expect(page.getByText("saves nothing")).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(/notification|system/i);
  }
});

test("a name and email are checked, and changing them saves and sends nothing", async ({ page, backend }) => {
  const name = page.getByRole("textbox", { name: "Name" });
  const email = page.getByRole("textbox", { name: "Email" });
  const save = page.getByRole("button", { name: "Save name and email" });
  await expect(email).toHaveValue(STAFF.email);
  await screenshots(page, "settings-account");

  await name.fill("  ");
  await email.fill("casey.at.example.com");
  await save.click();
  await expect(page.getByText("Add a name.")).toBeVisible();
  await expect(email).toHaveAccessibleDescription("Enter an email address like name@example.com.");
  await expect(name).toBeFocused();
  await screenshots(page, "settings-account-error");

  const before = backend.sent.length;
  await name.fill("Casey Renamed");
  await email.fill("");
  await save.click();
  await expect(page.getByText("Add an email address.")).toBeVisible();
  await email.fill("casey.renamed@example.com");
  await save.click();
  await expect(page.getByText("Nothing was saved. The new name")).toBeVisible();
  await expect(page.getByRole("button", { name: "Account: Casey Renamed" })).toBeVisible();
  await expect(name).toHaveValue("Casey Renamed");
  expect(backend.sent.slice(before)).toEqual([]);

  await page.reload();
  await expect(name).toHaveValue(STAFF.name);
  await expect(email).toHaveValue(STAFF.email);
});

const SECRETS = ["made-up-current-Quokka", "made-up-new-Narwhal", "made-up-other-Pangolin"];

test("a password is checked, then cleared, and is never stored or sent", async ({ page, backend }) => {
  const logged: string[] = [];
  page.on("console", (message) => logged.push(message.text()));
  const current = page.getByLabel("Current password");
  const next = page.getByLabel("New password", { exact: true });
  const repeat = page.getByLabel("Repeat new password");
  const change = page.getByRole("button", { name: "Change password" });

  for (const input of [current, next, repeat]) {
    await expect(input).toHaveAttribute("type", "password");
    // Either of these would have a password manager fill in or overwrite the real one.
    await expect(input).not.toHaveAttribute("autocomplete", /current-password|new-password/);
  }

  await change.click();
  await expect(current).toBeFocused();
  await expect(current).toHaveAccessibleDescription("Enter your current password.");
  await current.fill(SECRETS[0]);
  await next.fill("short");
  await change.click();
  await expect(next).toHaveAccessibleDescription("Use at least 8 characters for the new password.");
  await next.fill(SECRETS[1]);
  await repeat.fill(SECRETS[2]);
  await change.click();
  await expect(repeat).toHaveAccessibleDescription("The two new passwords don't match.");
  await expectNowhere(page, backend, SECRETS, logged, { typed: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshots(page, "settings-account-password-error");

  const before = backend.sent.length;
  await repeat.fill(SECRETS[1]);
  await repeat.press("Enter");
  await expect(page.getByText("Nothing was saved. Your password is the same as before.")).toBeVisible();
  for (const input of [current, next, repeat]) await expect(input).toHaveValue("");
  expect(backend.sent.slice(before)).toEqual([]);
  await expectNowhere(page, backend, SECRETS, logged);

  await page.reload();
  await expect(current).toHaveValue("");
  await expectNowhere(page, backend, SECRETS, logged);
});

test("typing on Account asks before leaving", async ({ page }) => {
  const people = page.getByRole("link", { name: "People" });
  const name = page.getByRole("textbox", { name: "Name" });
  await name.fill("Half typed");
  await people.click();
  await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(name).toHaveValue("Half typed");
  await name.fill(STAFF.name);

  await page.getByLabel("Current password").fill(SECRETS[0]);
  await people.click();
  await leaveDialog(page).getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/people$/);
  await page.goBack();
  await expect(page.getByLabel("Current password")).toHaveValue("");
});

test("choosing another View as asks before losing typing", async ({ page }) => {
  const viewAs = page.getByLabel("View as");
  const current = page.getByLabel("Current password");
  const chooseAdmin = async () => {
    await viewAs.click();
    await page.getByRole("option", { name: "Admin" }).click();
  };
  await current.fill(SECRETS[0]);
  await chooseAdmin();
  await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(viewAs).toHaveText("Owner");
  await expect(current).toHaveValue(SECRETS[0]);

  await chooseAdmin();
  await leaveDialog(page).getByRole("button", { name: "Leave" }).click();
  await expect(viewAs).toHaveText("Admin");
  await expect(current).toHaveValue("");
});

test("Account fits a phone", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.getByRole("button", { name: "Change password" }).click();
  await expectNoSidewaysScroll(page);
});
