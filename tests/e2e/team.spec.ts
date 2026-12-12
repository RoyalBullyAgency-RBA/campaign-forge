// Who's on the team, how they join, and what each role may do in Team.
import type { Locator, Page } from "@playwright/test";

import { newClient } from "../clients";
import { newAccount, newTeammate, type Account } from "../team";
import { expect, test } from "./another";
import { heldReads } from "./held";
import { choices, pageHeading, pasted, section, signIn, toasted } from "./steps";

test("An account that is not on the team sees only that it is not on the team and Sign out", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const stranger = await newAccount();
  await page.goto("/dashboard");
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("dashboard-as-owner");

  await page
    .getByRole("complementary")
    .getByRole("link", { name: /Stefan/ })
    .click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, stranger);
  const notice = page.getByRole("heading", { level: 1 });
  await expect(notice).toHaveText("This account isn't on the team");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  // Nothing else of the app: no sidebar, no top bar, no links.
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
  await shot("not-on-the-team");

  // The same from any other page of the app.
  await page.goto("/settings/account");
  await expect(notice).toHaveText("This account isn't on the team");
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await shot("not-on-the-team-from-settings");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/sign-in/);
  await shot("signed-out");
});

/** A teammate's row in Team, found by the email of the account the journey made. */
const teammateRow = (page: Page, who: Account): Locator =>
  section(page, "Teammates").getByRole("row").filter({ hasText: who.email });

/** An invite link in Team, found by the link the journey made. */
const inviteItem = (page: Page, link: string): Locator =>
  section(page, "Invite links").getByRole("listitem").filter({ hasText: link });

test("An owner makes an invite link for a new member and then revokes it", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/settings/team");
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText("Settings");
  const invites = section(page, "Invite links");
  await expect(invites.getByRole("button", { name: "Create and copy link" })).toBeVisible();
  await shot("team");

  const role = page.getByRole("combobox", { name: "New invite link" });
  await role.click();
  await expect(choices(page)).toHaveText(["Owner", "Admin", "Member"]);
  await shot("invite-roles");
  await choices(page)
    .filter({ hasText: /^Member$/ })
    .click();
  await expect(role).toHaveText("Member");
  await expect(invites.getByText("Clients only. Can't see Team.")).toBeVisible();

  // The Team page is read again once the link is made, and that read is held: nothing is copied
  // or said until the page has the new link to show. The run starts with one link of its own
  // (supabase/rows), and the page lists only it until then.
  const links = invites.getByRole("listitem");
  await expect(links).toHaveCount(1);
  const hold = await heldReads(page);
  const making = hold("teammates");
  const create = invites.getByRole("button", { name: "Create and copy link" });
  await create.click();
  await making.held;
  await expect(create).toBeDisabled();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  await expect(links).toHaveCount(1);
  await shot("invite-being-made");
  making.release();
  await toasted(page, "Invite link copied");
  const link = await pasted(page);
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/join\/[\w-]{24}$/);
  const invite = inviteItem(page, link);
  await expect(links).toHaveCount(2);
  await expect(invite.getByText("Member", { exact: true })).toBeVisible();
  await shot("invite-made");

  // The new teammate opens the link and makes their account.
  const newcomer = await another();
  await newcomer.goto(link);
  await expect(pageHeading(newcomer)).toHaveText("Join the team");
  await expect(newcomer.getByText("You're invited as a Member.")).toBeVisible();
  await shot("join", newcomer);
  const email = "jordan.reyes@test.local";
  await newcomer.getByRole("textbox", { name: "Name" }).fill("Jordan Reyes");
  await newcomer.getByRole("textbox", { name: "Email" }).fill(email);
  await newcomer.getByLabel("Password").fill("jordans-password-1");
  await newcomer.getByRole("button", { name: "Make account and join" }).click();
  await expect(pageHeading(newcomer)).toHaveText("Dashboard");
  await expect(
    newcomer.getByRole("complementary").getByRole("link", { name: /Jordan Reyes.*Member/ }),
  ).toBeVisible();
  await shot("joined", newcomer);

  await page.reload();
  const jordan = section(page, "Teammates").getByRole("row").filter({ hasText: email });
  await expect(jordan).toContainText("Jordan Reyes");
  await expect(jordan.getByRole("combobox", { name: "Role for Jordan Reyes" })).toHaveText(
    "Member",
  );
  await jordan.scrollIntoViewIfNeeded();
  await shot("new-member-on-team");

  const revoke = inviteItem(page, link).getByRole("button", { name: "Revoke" });
  const revoking = hold("teammates");
  await revoke.click();
  await revoking.held;
  await expect(revoke).toBeDisabled();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  await expect(inviteItem(page, link)).toHaveCount(1);
  await shot("invite-being-revoked");
  revoking.release();
  await toasted(page, "Invite link revoked");
  await expect(inviteItem(page, link)).toHaveCount(0);
  await shot("invite-revoked");

  // The revoked link, and a mistyped one, let nobody in.
  const late = await another();
  await late.goto(link);
  await expect(pageHeading(late)).toHaveText("This invite link doesn't work");
  await expect(late.getByRole("textbox")).toHaveCount(0);
  await shot("link-revoked", late);
  await late.goto(`${link.slice(0, -1)}_`);
  await expect(pageHeading(late)).toHaveText("This invite link doesn't work");
  await expect(late.getByRole("textbox")).toHaveCount(0);
});

test("An owner changes a teammate's role and removes a teammate", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const priya = await newTeammate("Priya Nair", "admin");
  const jordan = await newTeammate("Jordan Reyes", "member");
  const jordansPage = await another();
  await jordansPage.goto("/dashboard");
  await signIn(jordansPage, jordan);
  await expect(pageHeading(jordansPage)).toHaveText("Dashboard");

  await page.goto("/settings/team");
  await signIn(page, owner);
  const teammates = section(page, "Teammates");
  await expect(teammates.getByText(/^\d+ people can sign in\.$/)).toBeVisible();
  await expect(teammateRow(page, owner)).toContainText("Stefan (you)");
  await expect(teammateRow(page, owner).getByRole("combobox")).toHaveCount(0);
  await expect(teammateRow(page, owner).getByRole("button", { name: "Remove" })).toHaveCount(0);
  await shot("teammates");

  const priyasRole = teammateRow(page, priya).getByRole("combobox", {
    name: "Role for Priya Nair",
  });
  await expect(priyasRole).toHaveText("Admin");
  await priyasRole.click();
  await expect(choices(page)).toHaveText(["Owner", "Admin", "Member"]);
  await shot("role-choices");
  await choices(page)
    .filter({ hasText: /^Member$/ })
    .click();
  await toasted(page, "Priya Nair is now a Member");
  await expect(priyasRole).toHaveText("Member");
  await priyasRole.scrollIntoViewIfNeeded();
  await shot("priya-member");

  await teammateRow(page, jordan).getByRole("button", { name: "Remove" }).click();
  await toasted(page, "Removed Jordan Reyes");
  await expect(teammateRow(page, jordan)).toHaveCount(0);
  await expect(priyasRole).toHaveText("Member");
  await shot("jordan-removed");

  // The page reads the team again as it was saved.
  await page.reload();
  await expect(priyasRole).toHaveText("Member");
  await expect(teammateRow(page, jordan)).toHaveCount(0);

  // Jordan, still signed in elsewhere, can no longer open the app.
  await jordansPage.reload();
  await expect(pageHeading(jordansPage)).toHaveText("This account isn't on the team");
  await expect(jordansPage.getByRole("link")).toHaveCount(0);
  await shot("removed-not-on-the-team", jordansPage);
});

test("An admin invites and manages teammates but cannot make or change an owner", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "admin");
  const priya = await newTeammate("Priya Nair", "owner");
  const jordan = await newTeammate("Jordan Reyes", "member");
  const sam = await newTeammate("Sam Ortiz", "member");
  await page.goto("/settings");
  await signIn(page, me);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Account", "Team"]);
  await sections.getByRole("link", { name: "Team" }).click();
  await expect(page).toHaveURL(/\/settings\/team$/);

  const priyasRow = teammateRow(page, priya);
  await expect(priyasRow.getByRole("cell").nth(1)).toHaveText("Owner");
  await expect(priyasRow.getByRole("combobox")).toHaveCount(0);
  await expect(priyasRow.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await priyasRow.scrollIntoViewIfNeeded();
  await shot("owners-locked");

  const role = page.getByRole("combobox", { name: "New invite link" });
  await role.click();
  await expect(choices(page)).toHaveText(["Admin", "Member"]);
  await shot("invite-roles-without-owner");
  await choices(page)
    .filter({ hasText: /^Admin$/ })
    .click();
  const invites = section(page, "Invite links");
  await expect(invites.getByText("Everything except changing owners.")).toBeVisible();
  await invites.getByRole("button", { name: "Create and copy link" }).click();
  await toasted(page, "Invite link copied");
  const invite = inviteItem(page, await pasted(page));
  await expect(invite.getByText("Admin", { exact: true })).toBeVisible();
  await shot("admin-invite-made");

  const jordansRole = teammateRow(page, jordan).getByRole("combobox", {
    name: "Role for Jordan Reyes",
  });
  await jordansRole.click();
  await expect(choices(page)).toHaveText(["Admin", "Member"]);
  await shot("teammate-roles-without-owner");
  await choices(page)
    .filter({ hasText: /^Admin$/ })
    .click();
  await toasted(page, "Jordan Reyes is now an Admin");
  await expect(jordansRole).toHaveText("Admin");
  await jordansRole.scrollIntoViewIfNeeded();
  await shot("jordan-admin");

  await teammateRow(page, sam).getByRole("button", { name: "Remove" }).click();
  await toasted(page, "Removed Sam Ortiz");
  await expect(teammateRow(page, sam)).toHaveCount(0);
  await shot("sam-removed");

  // The page reads the team again as it was saved.
  await page.reload();
  await expect(jordansRole).toHaveText("Admin");
  await expect(teammateRow(page, sam)).toHaveCount(0);
});

test("A member can't open Team, from Settings or by its address", async ({ page, shot }) => {
  const me = await newTeammate("Jordan Reyes", "member");
  await page.goto("/settings");
  await signIn(page, me);
  await expect(page).toHaveURL(/\/settings\/account$/);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Account"]);
  await shot("settings-without-team");

  await page.goto("/settings/team");
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole("heading", { name: "Invite links" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Teammates" })).toHaveCount(0);
  await shot("team-by-address");
});

test("An account that isn't on the team joins by opening an invite link while signed in", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const stranger = await newAccount();
  await page.goto("/settings/team");
  await signIn(page, owner);
  await page.getByRole("combobox", { name: "New invite link" }).click();
  await choices(page)
    .filter({ hasText: /^Admin$/ })
    .click();
  await section(page, "Invite links").getByRole("button", { name: "Create and copy link" }).click();
  await toasted(page, "Invite link copied");
  const link = await pasted(page);

  await page
    .getByRole("complementary")
    .getByRole("link", { name: /Stefan/ })
    .click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, stranger);
  await expect(pageHeading(page)).toHaveText("This account isn't on the team");
  await page.goto(link);
  await expect(pageHeading(page)).toHaveText("Join the team");
  await expect(page.getByText(`Signed in as ${stranger.email}.`)).toBeVisible();
  await expect(page.getByText("You're invited as an Admin.")).toBeVisible();
  await page.getByRole("textbox", { name: "Name" }).fill("Sam Ortiz");
  await shot("join-signed-in");
  await page.getByRole("button", { name: "Join the team" }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(
    page.getByRole("complementary").getByRole("link", { name: /Sam Ortiz.*Admin/ }),
  ).toBeVisible();
  await shot("joined-as-admin");
});

test("A member sees the clients but cannot manage the team or delete a client", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Priya Nair", "owner");
  const me = await newTeammate("Stefan", "member");
  const name = "Riverside Roofing";
  const other = "Lakeview Plumbing";
  const id = await newClient(owner, name, {
    businessName: "Riverside Roofing",
    phone: "(217) 555-0148",
  });
  await newClient(owner, other);
  await page.goto("/dashboard");
  await signIn(page, me);
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await expect(page.getByRole("link", { name: /Stefan\s*Member/ })).toBeVisible();

  await sidebar.getByRole("link", { name: "Clients" }).click();
  await expect(pageHeading(page)).toHaveText("Clients");
  await expect(page.getByRole("row").filter({ hasText: name })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: other })).toBeVisible();
  await shot("clients");

  await sidebar.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Account"]);
  await expect(page.getByRole("heading", { name: "Invite links" })).toHaveCount(0);
  await shot("settings-without-team");

  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Switch/ })
    .click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Find a client" }).fill(name);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: new RegExp(name) })
    .click();
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));
  await sidebar.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${id}/settings$`));
  await expect(page.getByRole("textbox", { name: "Internal name" })).toHaveValue(name);
  await expect(page.getByRole("textbox", { name: "Internal name" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Rename client" })).toBeDisabled();
  await expect(page.getByRole("combobox", { name: "Voice model" })).toBeDisabled();
  const remove = page.getByRole("button", { name: "Delete client" });
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeDisabled();
  await expect(page.getByText("Only an owner or admin can delete a client.")).toBeVisible();
  await shot("cannot-delete-client");
});
