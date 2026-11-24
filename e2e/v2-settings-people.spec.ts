import type { Page } from "@playwright/test";
import { expect, STAFF, test } from "./fake-backend";
import { expectNoSidewaysScroll, leaveDialog, PHONE, screenshots } from "./helpers";

test.use({ signedIn: true });

const people = (page: Page) => page.getByRole("list", { name: "People" }).getByRole("listitem");
const row = (page: Page, name: string) => people(page).filter({ hasText: name });

async function viewAs(page: Page, role: "Owner" | "Admin" | "Member") {
  await page.getByLabel("View as").click();
  await page.getByRole("option", { name: role }).click();
  await expect(page.getByLabel("View as")).toHaveText(role);
}

async function choose(page: Page, role: "Owner" | "Admin" | "Member") {
  await page.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: role }).click();
}

// From the top, so the header that stays in view isn't drawn over the page.
async function shoot(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await screenshots(page, name);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/v2/settings/people");
  await expect(people(page)).toHaveCount(4);
});

test("everyone is listed with name, email and role", async ({ page }) => {
  await expect(page.getByText("saves nothing")).toBeVisible();
  for (const [name, email, role] of [
    [STAFF.name, STAFF.email, "Owner"],
    ["Sample Owner", "sample.owner@example.com", "Owner"],
    ["Sample Admin", "sample.admin@example.com", "Admin"],
    ["Sample Member", "sample.member@example.com", "Member"],
  ]) {
    await expect(row(page, name)).toContainText(email);
    await expect(row(page, name)).toContainText(`Role: ${role}`);
  }
  await expect(row(page, STAFF.name)).toContainText("You");
});

test("a person's name and role are edited, cancelled, and start over on reload", async ({ page, backend }) => {
  const before = backend.sent.length;
  await page.getByRole("button", { name: "Edit Sample Member" }).click();
  const name = page.getByRole("textbox", { name: "Name" });
  await name.fill("Never kept");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(row(page, "Sample Member")).toBeVisible();

  await page.getByRole("button", { name: "Edit Sample Member" }).click();
  await name.fill(" ");
  await page.getByRole("button", { name: "Save person" }).click();
  await expect(name).toHaveAccessibleDescription("Add a name.");
  await name.fill("Robin Sample");
  await choose(page, "Admin");
  await shoot(page, "settings-people-edit");
  await page.getByRole("button", { name: "Save person" }).click();
  await expect(row(page, "Robin Sample")).toContainText("Role: Admin");
  await expect(page.getByText("Robin Sample is changed on this page. Nothing was saved.")).toBeVisible();
  expect(backend.sent.slice(before)).toEqual([]);

  await page.reload();
  await expect(row(page, "Sample Member")).toContainText("Role: Member");
});

test("a person is removed after confirming", async ({ page }) => {
  const dialog = page.getByRole("alertdialog", { name: "Remove Sample Member?" });
  await page.getByRole("button", { name: "Remove Sample Member" }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(people(page)).toHaveCount(4);

  await page.getByRole("button", { name: "Remove Sample Member" }).click();
  await dialog.getByRole("button", { name: "Remove person" }).click();
  await expect(people(page)).toHaveCount(3);
  await expect(page.getByText("Sample Member is off this list. Nothing was saved.")).toBeVisible();
});

test("the last Owner can't be removed or given another role", async ({ page }) => {
  const me = row(page, STAFF.name);
  await expect(me).toContainText("You can't remove yourself.");
  await page.getByRole("button", { name: "Remove Sample Owner" }).click();
  await page.getByRole("button", { name: "Remove person" }).click();
  await expect(people(page)).toHaveCount(3);

  await expect(me).toContainText("The last Owner can't be removed.");
  await expect(page.getByRole("button", { name: `Remove ${STAFF.name}` })).toBeDisabled();
  await page.getByRole("button", { name: `Edit ${STAFF.name}` }).click();
  await expect(me).toContainText("The last Owner can't be given another role.");
  await page.getByRole("combobox", { name: "Role" }).click();
  await expect(page.getByRole("option", { name: "Admin" })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByRole("option", { name: "Member" })).toHaveAttribute("aria-disabled", "true");
});

test("an Admin can't change or remove an Owner, or make one", async ({ page }) => {
  await viewAs(page, "Admin");
  const owner = row(page, "Sample Owner");
  await expect(owner).toContainText("Only an Owner can change an Owner.");
  await expect(owner).toContainText("Only an Owner can remove an Owner.");
  await expect(page.getByRole("button", { name: "Edit Sample Owner" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove Sample Owner" })).toBeDisabled();

  await page.getByRole("button", { name: "Edit Sample Member" }).click();
  await expect(row(page, "sample.member@example.com")).toContainText("Only an Owner can make someone an Owner.");
  await page.getByRole("combobox", { name: "Role" }).click();
  await expect(page.getByRole("option", { name: "Owner" })).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("option", { name: "Admin" }).click();
  await page.getByRole("button", { name: "Save person" }).click();
  await expect(row(page, "Sample Member")).toContainText("Role: Admin");
});

const invites = (page: Page) => page.getByRole("list", { name: "Invites" }).getByRole("listitem");

async function invite(page: Page, name: string, email: string) {
  await page.getByRole("button", { name: "Invite someone" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByRole("button", { name: "Create invite link" }).click();
}

test("someone is invited with a link to copy, and the invite is cancelled", async ({ page, backend, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const before = backend.sent.length;
  await invite(page, "", "jordan");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription("Add a name.");
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveAccessibleDescription(
    "Enter an email address like name@example.com.",
  );
  await page.getByRole("textbox", { name: "Name" }).fill("Jordan Sample");
  await page.getByRole("textbox", { name: "Email" }).fill("jordan.sample@example.com");
  await choose(page, "Admin");
  await shoot(page, "settings-people-invite");
  await page.getByRole("button", { name: "Create invite link" }).click();

  const jordan = invites(page).filter({ hasText: "Jordan Sample" });
  await expect(jordan).toContainText("jordan.sample@example.com");
  await expect(jordan).toContainText("Role: Admin");
  await expect(jordan).toContainText("This is a sample link and opens nothing.");
  const link = await jordan.getByRole("textbox", { name: "Invite link" }).inputValue();
  expect(link).toMatch(/^https:\/\/example\.com\/sample-invite\//);
  await jordan.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("Link copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await shoot(page, "settings-people");
  await page.setViewportSize(PHONE);
  await expectNoSidewaysScroll(page);

  const dialog = page.getByRole("alertdialog", { name: "Cancel the invite for Jordan Sample?" });
  await jordan.getByRole("button", { name: "Cancel invite" }).click();
  await dialog.getByRole("button", { name: "Keep invite" }).click();
  await expect(jordan).toBeVisible();
  await jordan.getByRole("button", { name: "Cancel invite" }).click();
  await dialog.getByRole("button", { name: "Cancel invite" }).click();
  await expect(page.getByText("No invites waiting.")).toBeVisible();
  expect(backend.sent.slice(before)).toEqual([]);
});

test("a link that can't be copied says so and is selected", async ({ page }) => {
  await invite(page, "Jordan Sample", "jordan.sample@example.com");
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("Made to fail by the test"));
  });
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByText("The link couldn't be copied. It's selected, so copy it yourself.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Invite link" })).toBeFocused();
});

test("an Admin can't invite an Owner, and cancelling the form invites nobody", async ({ page }) => {
  await viewAs(page, "Admin");
  await page.getByRole("button", { name: "Invite someone" }).click();
  await expect(page.getByText("Only an Owner can invite an Owner.")).toBeVisible();
  await page.getByRole("combobox", { name: "Role" }).click();
  await expect(page.getByRole("option", { name: "Owner" })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("No invites waiting.")).toBeVisible();
});

test("typing on People asks before leaving", async ({ page }) => {
  await page.getByRole("button", { name: "Invite someone" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Half typed");
  await page.getByRole("link", { name: "Account", exact: true }).click();
  await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Half typed");
});

test("a Member is refused People and API keys, by tab and by address", async ({ page }) => {
  const tabs = page.getByRole("navigation", { name: "Settings" }).getByRole("link");
  const refused = page.getByText("Only Owners and Admins can open this page.");
  await viewAs(page, "Member");
  await expect(tabs).toHaveText(["Account"]);
  await expect(refused).toBeVisible();
  await expect(page.getByText("Sample Admin")).toHaveCount(0);
  await shoot(page, "settings-member-refused");
  await page.setViewportSize(PHONE);
  await expectNoSidewaysScroll(page);

  // A reload would show the page as an Owner again, so the address changes without one.
  const open = (address: string) =>
    page.evaluate((to) => {
      window.history.pushState({}, "", to);
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    }, address);
  await open("/v2/settings/api-keys");
  await expect(page).toHaveTitle(/API keys/);
  await expect(refused).toBeVisible();
  await expect(page.getByText("ElevenLabs")).toHaveCount(0);
  for (const address of ["/v2/settings/api-keys/", "/v2/settings/API-Keys"]) {
    await open("/v2/settings/account");
    await expect(page.getByRole("button", { name: "Save name and email" })).toBeVisible();
    await open(address);
    await expect(refused).toBeVisible();
    await expect(page.getByText("ElevenLabs")).toHaveCount(0);
  }
  await open("/v2/settings/account");
  await expect(page.getByRole("button", { name: "Save name and email" })).toBeVisible();
  await open("/v2/settings/people");
  await expect(refused).toBeVisible();

  await viewAs(page, "Admin");
  await expect(tabs).toHaveText(["Account", "People", "API keys"]);
  await expect(people(page)).toHaveCount(4);
});

test("a person who gives up their own role is refused straight away", async ({ page }) => {
  await page.getByRole("button", { name: `Edit ${STAFF.name}` }).click();
  await choose(page, "Member");
  await page.getByRole("button", { name: "Save person" }).click();
  await expect(page.getByText("Only Owners and Admins can open this page.")).toBeVisible();
  await expect(page.getByLabel("View as")).toHaveText("Member");
});
