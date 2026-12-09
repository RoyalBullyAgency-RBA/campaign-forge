// Who's on the team, and what each role sees: agency Settings, Team.
import { choose, expect, pageHeading, section, test, toasted, viewAs } from "./helpers";

test("An owner makes an invite link for a new member and then revokes it", async ({ page, shot }) => {
  await page.goto("/v2/settings/team");
  const invites = section(page, "Invite links");
  const links = invites.locator("code");
  await expect(invites.getByRole("button", { name: "Create and copy link" })).toBeVisible();
  await expect(links).toHaveCount(0);
  await shot("team");

  const role = page.getByRole("combobox", { name: "New invite link" });
  await role.click();
  await expect(page.getByRole("option")).toHaveText(["Owner", "Admin", "Member"]);
  await shot("invite-roles");
  await page.getByRole("option", { name: "Member", exact: true }).click();
  await expect(role).toHaveText("Member");
  await expect(invites.getByText("Clients only. Can't see Team.")).toBeVisible();

  await invites.getByRole("button", { name: "Create and copy link" }).click();
  await toasted(page, "Invite link copied");
  await expect(links).toHaveCount(1);
  await expect(links).toHaveText(/^https:\/\/app\.campaignforgehq\.com\/join\/\S+$/);
  const invite = invites.locator("div").filter({ has: page.locator("code") }).last();
  await expect(invite.getByText("Member", { exact: true })).toBeVisible();
  await shot("invite-made");

  await invite.getByRole("button", { name: "Revoke" }).click();
  await expect(links).toHaveCount(0);
  await shot("invite-revoked");
});

test("An owner changes a teammate's role and removes a teammate", async ({ page, shot }) => {
  await page.goto("/v2/settings/team");
  const teammates = section(page, "Teammates");
  await expect(teammates.getByText("3 people can sign in.")).toBeVisible();
  await shot("teammates");

  const priya = page.getByRole("combobox", { name: "Role for Priya Nair" });
  await expect(priya).toHaveText("Admin");
  await priya.click();
  await expect(page.getByRole("option")).toHaveText(["Owner", "Admin", "Member"]);
  await shot("role-choices");
  await page.getByRole("option", { name: "Member", exact: true }).click();
  await expect(priya).toHaveText("Member");
  await shot("priya-member");

  const jordan = teammates.getByRole("row").filter({ hasText: "Jordan Reyes" });
  await jordan.getByRole("button", { name: "Remove" }).click();
  await toasted(page, "Removed Jordan Reyes");
  await expect(jordan).toHaveCount(0);
  await expect(teammates.getByText("2 people can sign in.")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Role for Priya Nair" })).toHaveText("Member");
  await shot("jordan-removed");
});

test("A member sees the clients but cannot manage the team or delete a client", async ({ page, shot }) => {
  await page.goto("/v2/dashboard");
  await viewAs(page, "Member");
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByRole("link", { name: /Stefan.*Member/ })).toBeVisible();

  await sidebar.getByRole("link", { name: "Clients" }).click();
  await expect(pageHeading(page)).toHaveText("Clients");
  await expect(page.getByRole("table").getByRole("link")).toHaveText([/Lakeview Plumbing$/, /Riverside Roofing$/, /Summit Pest Control$/]);
  await shot("clients");

  await sidebar.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/account$/);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Account"]);
  await expect(page.getByRole("heading", { name: "Invite links" })).toHaveCount(0);
  await shot("settings-without-team");

  await page.getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Riverside Roofing/ }).click();
  await sidebar.getByRole("link", { name: "Settings" }).click();
  await expect(pageHeading(page)).toContainText("Riverside Roofing");
  const remove = page.getByRole("button", { name: "Delete client" });
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeDisabled();
  await expect(page.getByText("Only an owner or admin can delete a client.")).toBeVisible();
  await shot("cannot-delete-client");
});

test("An account that is not on the team sees only that it is not on the team and Sign out", async ({ page, shot }) => {
  await page.goto("/v2/dashboard");
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("dashboard-as-owner");

  await viewAs(page, "Not staff");
  const notice = page.getByRole("heading", { level: 1 });
  await expect(notice).toHaveText("This account isn't on the team");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  // Nothing else of the app: no sidebar, no top bar, no links.
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
  await shot("not-on-the-team");

  // The same from a client's page.
  await viewAs(page, "Owner");
  await page.getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Riverside Roofing/ }).click();
  await expect(pageHeading(page)).toContainText("Riverside Roofing");
  await shot("client-as-owner");
  await viewAs(page, "Not staff");
  await expect(notice).toHaveText("This account isn't on the team");
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByText("Riverside Roofing")).toHaveCount(0);
  await shot("not-on-the-team-from-a-client");
});

test("An admin invites and manages teammates but cannot make or change an owner", async ({ page, shot }) => {
  await page.goto("/v2/settings/team");
  // Set up as the owner: Priya becomes a second owner.
  await choose(page, page.getByRole("combobox", { name: "Role for Priya Nair" }), "Owner");

  await viewAs(page, "Admin");
  const teammates = section(page, "Teammates");
  const priya = teammates.getByRole("row").filter({ hasText: "Priya Nair" });
  await expect(priya.getByRole("combobox")).toHaveCount(0);
  await expect(priya.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await expect(priya.getByRole("cell").nth(1)).toHaveText("Owner");
  await shot("owners-locked");

  const role = page.getByRole("combobox", { name: "New invite link" });
  await role.click();
  await expect(page.getByRole("option")).toHaveText(["Admin", "Member"]);
  await shot("invite-roles-without-owner");
  await page.getByRole("option", { name: "Admin", exact: true }).click();
  const invites = section(page, "Invite links");
  await invites.getByRole("button", { name: "Create and copy link" }).click();
  await toasted(page, "Invite link copied");
  const invite = invites.locator("div").filter({ has: page.locator("code") }).last();
  await expect(invite.getByText("Admin", { exact: true })).toBeVisible();
  await shot("admin-invite-made");

  const jordan = page.getByRole("combobox", { name: "Role for Jordan Reyes" });
  await jordan.click();
  await expect(page.getByRole("option")).toHaveText(["Admin", "Member"]);
  await shot("teammate-roles-without-owner");
  await page.getByRole("option", { name: "Admin", exact: true }).click();
  await expect(jordan).toHaveText("Admin");
  await shot("jordan-admin");
});
