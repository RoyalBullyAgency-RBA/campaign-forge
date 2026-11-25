// Teams, invitations and people profiles.
import type { Page } from "@playwright/test";
import type { FakeBackend } from "./fake/backend";
import { PASSWORD } from "./fake/auth";
import { asAccount, seedCampaign, seedTeam, type SeedUser } from "./seed";
import { expect, failedRequest, test, toast } from "./test";

const done = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

const seedGrace = (backend: FakeBackend) =>
  asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });

/** The row of one team member. */
const member = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test.describe("team", () => {
  test("one is created, and becomes the workspace", async ({ app, backend, user }) => {
    await app.goto("/team");
    await app.getByRole("button", { name: "Create a Team" }).click();
    await app.getByLabel("Team Name").fill("Acme");
    await app.getByRole("button", { name: "Create Team" }).click();
    await done(app, "Team created!");
    await expect(app.getByText("Ada Lovelace (You — Owner)")).toBeVisible();
    const team = backend.db.one("teams", {});
    expect(team).toMatchObject({ name: "Acme", owner_id: user.id, max_members: 10 });
    expect(backend.db.one("profiles", { id: user.id }).active_team_id).toBe(team.id);
  });

  test("an admin invites a member by email", async ({ app, backend, baseURL, consoleErrors, user }) => {
    const grace = seedGrace(backend);
    const team = seedTeam(backend, grace, [user]);
    backend.db.update("team_members", { user_id: user.id }, { role: "admin" });
    await app.goto("/team");
    await app.getByRole("button", { name: "Invite Member" }).click();
    await app.getByLabel("Email Address").fill("New@Example.com");
    await app.getByRole("button", { name: "Send Invitation" }).click();
    await done(app, "Invitation sent!");
    expect(backend.callsTo("invite-team-member")).toEqual([{ team_id: team.id, email: "new@example.com" }]);
    const invitation = backend.db.one("team_invitations", { email: "new@example.com" });
    expect(invitation).toMatchObject({ team_id: team.id, invited_by: user.id, status: "pending" });
    const link = `${baseURL ?? ""}/accept-invite?token=${invitation.token}`;
    await expect(app.getByRole("dialog").getByRole("textbox")).toHaveValue(link);
    await app.getByRole("button", { name: "Done" }).click();

    consoleErrors.push(failedRequest(400, "Bad Request"));
    await app.getByRole("button", { name: "Invite Member" }).click();
    await app.getByLabel("Email Address").fill("new@example.com");
    await app.getByRole("button", { name: "Send Invitation" }).click();
    await expect(app.getByText("Edge Function returned a non-2xx status code")).toBeVisible();
  });

  test("an owner with an invite link cannot invite by email", async ({ app, backend, pageErrors, user }) => {
    // The link is an invitation without an address, which the form trips over.
    pageErrors.push("TypeError: Cannot read properties of null (reading 'toLowerCase')");
    const team = seedTeam(backend, user);
    backend.db.insert("team_invitations", { team_id: team.id, invited_by: user.id, email: null });
    await app.goto("/team");
    await expect(app.getByRole("button", { name: "Cancel invitation" })).toBeVisible();
    await app.getByRole("button", { name: "Invite Member" }).click();
    await app.getByLabel("Email Address").fill("new@example.com");
    await app.getByRole("button", { name: "Send Invitation" }).click();
    await expect(app.getByRole("dialog", { name: "Invite a Team Member" })).toBeVisible();
    expect(backend.callsTo("invite-team-member")).toEqual([]);
  });

  test("an invitation is cancelled", async ({ app, backend, user }) => {
    const team = seedTeam(backend, user);
    const { id } = backend.db.insert("team_invitations", {
      team_id: team.id,
      invited_by: user.id,
      email: "new@example.com",
    });
    await app.goto("/team");
    const pending = app.getByRole("listitem").filter({ hasText: "new@example.com" });
    await pending.getByRole("button", { name: "Cancel invitation" }).click();
    await app.getByRole("button", { name: "Cancel invite" }).click();
    await done(app, "Invitation cancelled");
    await expect(pending).toHaveCount(0);
    expect(backend.db.one("team_invitations", { id }).status).toBe("cancelled");
  });

  test("the invite link is made again, and the old one stops working", async ({ app, backend, baseURL, user }) => {
    seedTeam(backend, user);
    await app.goto("/team");
    const link = app.getByRole("main").getByRole("textbox").first();
    await expect(link).toHaveValue(/accept-invite[?]token=/);
    const old = backend.db.one("team_invitations", { status: "pending" });
    await expect(link).toHaveValue(`${baseURL ?? ""}/accept-invite?token=${old.token}`);
    await app.getByRole("button", { name: "Regenerate" }).click();
    await done(app, "New invite link generated. The old one no longer works.");
    const fresh = backend.db.one("team_invitations", { status: "pending" });
    expect(fresh.id).not.toBe(old.id);
    await expect(link).toHaveValue(`${baseURL ?? ""}/accept-invite?token=${fresh.token}`);
    expect(backend.db.one("team_invitations", { id: old.id }).status).toBe("cancelled");
  });

  test("a member is promoted, demoted and removed", async ({ app, backend, user }) => {
    const grace = seedGrace(backend);
    const team = seedTeam(backend, user, [grace]);
    const role = () => backend.db.one("team_members", { team_id: team.id, user_id: grace.id }).role;
    await app.goto("/team");
    await member(app, "Grace Hopper").getByRole("button", { name: "Promote" }).click();
    await done(app, "Member promoted to admin");
    await expect(member(app, "Grace Hopper").getByText("Admin", { exact: true })).toBeVisible();
    expect(role()).toBe("admin");
    await member(app, "Grace Hopper").getByRole("button", { name: "Demote" }).click();
    await done(app, "Admin demoted to member");
    await expect(member(app, "Grace Hopper").getByText("Member", { exact: true })).toBeVisible();
    expect(role()).toBe("member");

    await member(app, "Grace Hopper").getByRole("button", { name: "Remove" }).click();
    await expect(app.getByRole("alertdialog")).toContainText("Remove Grace Hopper from the team?");
    await app.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await done(app, "Member removed");
    await expect(member(app, "Grace Hopper")).toHaveCount(0);
    expect(backend.db.rows("team_members")).toEqual([]);
    expect(backend.db.one("profiles", { id: grace.id }).active_team_id).toBeNull();
  });

  test("it is renamed", async ({ app, backend, user }) => {
    seedTeam(backend, user);
    await app.goto("/team");
    await app.getByRole("button", { name: "Edit team name" }).click();
    const name = app.getByRole("main").getByRole("textbox").last();
    await expect(name).toHaveValue("Acme");
    await name.fill("Bolt");
    await name.press("Enter");
    await done(app, "Team name updated");
    await expect(app.getByRole("main").getByText("Bolt", { exact: true })).toBeVisible();
    expect(backend.db.one("teams", {}).name).toBe("Bolt");
  });

  test("a file is uploaded and deleted", async ({ app, backend, user }) => {
    const team = seedTeam(backend, user);
    await app.goto("/team");
    const file = { name: "house style.txt", mimeType: "text/plain", buffer: Buffer.from("Be warm") };
    await app.locator("input[type=file]").setInputFiles(file);
    await done(app, "File uploaded");
    await expect(app.getByText("Text extracted")).toBeVisible();
    expect(backend.db.one("team_files", {})).toMatchObject({
      team_id: team.id,
      file_name: "house style.txt",
      extracted_text: "Be warm",
    });
    await app.getByRole("button", { name: "Delete" }).click();
    await done(app, "File deleted");
    await expect(app.getByText("No team files yet.")).toBeVisible();
    expect(backend.storage.paths("team-files")).toEqual([]);
  });

  test("its ownership is transferred", async ({ app, backend, user }) => {
    const grace = seedGrace(backend);
    const team = seedTeam(backend, user, [grace]);
    await app.goto("/team");
    await app.getByRole("button", { name: "Transfer Ownership" }).click();
    const dialog = app.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await app.getByRole("option", { name: "Grace Hopper" }).click();
    await dialog.getByRole("checkbox").click();
    await dialog.getByRole("button", { name: "Transfer Ownership" }).click();
    await done(app, "Ownership transferred.");
    await expect(app.getByText("Owned by Grace Hopper")).toBeVisible();
    expect(backend.db.one("teams", { id: team.id }).owner_id).toBe(grace.id);
    expect(backend.db.one("team_members", {})).toMatchObject({ user_id: user.id, invited_by: grace.id });
  });

  test("it is disbanded", async ({ app, backend, user }) => {
    const grace = seedGrace(backend);
    seedTeam(backend, user, [grace]);
    await app.goto("/team");
    await app.getByRole("button", { name: "Disband Team" }).click();
    await app.getByRole("button", { name: "Disband team", exact: true }).click();
    await done(app, "Team disbanded");
    await expect(app).toHaveURL(/[/]dashboard$/);
    expect(backend.db.rows("teams")).toEqual([]);
    expect(backend.db.rows("team_members")).toEqual([]);
    expect(backend.db.rows("profiles").map(({ active_team_id }) => active_team_id)).toEqual([null, null]);
  });

  test("a member sees it, and leaves", async ({ app, backend, user }) => {
    const grace = seedGrace(backend);
    seedTeam(backend, grace, [user]);
    await app.goto("/team");
    await expect(app.getByText("Owned by Grace Hopper")).toBeVisible();
    await expect(app.getByRole("button", { name: "Invite Member" })).toBeHidden();
    await app.getByRole("button", { name: "Leave Team" }).click();
    await app.getByRole("button", { name: "Leave team", exact: true }).click();
    await done(app, "You left the team");
    await expect(app).toHaveURL(/[/]dashboard$/);
    expect(backend.db.rows("team_members")).toEqual([]);
    expect(backend.db.one("profiles", { id: user.id }).active_team_id).toBeNull();
  });

  test("the workspace is switched", async ({ app, backend, user }) => {
    const grace = seedGrace(backend);
    seedTeam(backend, grace, [user]);
    await app.goto("/dashboard");
    await app.getByRole("button", { name: "Acme Member" }).click();
    await app.getByRole("menuitem", { name: "Personal" }).click();
    await done(app, "Switched to Personal");
    await expect(app.getByRole("button", { name: "Personal" })).toBeVisible();
    await expect.poll(() => backend.db.one("profiles", { id: user.id }).active_team_id).toBeNull();
  });
});

test.describe("invitation", () => {
  function seedInvitation(backend: FakeBackend, email: string | null = null, given: object = {}) {
    const grace = seedGrace(backend);
    const team = seedTeam(backend, grace);
    const { token } = backend.db.insert("team_invitations", {
      team_id: team.id,
      invited_by: grace.id,
      email,
      ...given,
    });
    return { grace, team, open: `/accept-invite?token=${token}` };
  }

  test("a signed-in user joins", async ({ app, backend, user }) => {
    const { grace, team, open } = seedInvitation(backend, user.email);
    await app.goto(open);
    await expect(app.getByRole("heading", { name: "You've joined Acme!" })).toBeVisible();
    await expect(app).toHaveURL(/[/]dashboard$/);
    await expect(app.getByRole("button", { name: "Acme Member" })).toBeVisible();
    expect(backend.db.one("team_members", {})).toMatchObject({ team_id: team.id, user_id: user.id, role: "member" });
    expect(backend.db.one("team_invitations", {}).status).toBe("accepted");
    expect(backend.db.one("notifications", { user_id: grace.id }).message).toBe(
      "Ada Lovelace accepted your invitation and joined Acme",
    );
  });

  test("a visitor signs in, and then joins", async ({ backend, page, user }) => {
    const { open } = seedInvitation(backend);
    await page.goto(open);
    await expect(page.getByText("Invited by Grace Hopper")).toBeVisible();
    await page.getByRole("button", { name: "Sign In to Accept" }).click();
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "You've joined Acme!" })).toBeVisible();
    expect(backend.db.one("team_members", {}).user_id).toBe(user.id);
    expect(backend.db.one("team_invitations", {}).status).toBe("pending");
  });

  test("one for someone else is refused", async ({ app, backend, consoleErrors }) => {
    consoleErrors.push(failedRequest(403, "Forbidden"));
    const { open } = seedInvitation(backend, "someone@example.com");
    await app.goto(open);
    await expect(app.getByRole("heading", { name: "Couldn't accept invitation" })).toBeVisible();
    expect(backend.db.rows("team_members")).toEqual([]);
  });

  test("a cancelled one says so", async ({ backend, page }) => {
    const { open } = seedInvitation(backend, null, { status: "cancelled" });
    await page.goto(open);
    await expect(page.getByRole("heading", { name: "This invitation is no longer valid." })).toBeVisible();
  });

  test("an unknown link says so", async ({ page }) => {
    await page.goto(`/accept-invite?token=${crypto.randomUUID()}`);
    await expect(page.getByText("Invalid invitation link.")).toBeVisible();
    await page.goto("/accept-invite");
    await expect(page.getByText("Please request a new invitation from your team owner.")).toBeVisible();
  });

  test("a pasted link is followed", async ({ app, backend }) => {
    const { open } = seedInvitation(backend);
    await app.goto("/team");
    await app.getByRole("button", { name: "I have an invite link" }).click();
    await app.getByRole("alertdialog").getByRole("textbox").fill(`https://app.example.com${open}`);
    await app.getByRole("button", { name: "Continue" }).click();
    await expect(app.getByRole("heading", { name: "You've joined Acme!" })).toBeVisible();
  });
});

test.describe("people profiles", () => {
  const TOKEN = "pc_live_0123456789abcdef";
  const people = [
    { name: "Rosalind", files: { "02-writing-style.md": "Short **sentences**.", "00-start-here.md": "Hello" } },
  ];

  async function connect(page: Page) {
    await page.goto("/people-profiles");
    await page.getByRole("main").getByRole("button", { name: "Connect People Cloner" }).first().click();
    await page.getByLabel("Integration token").fill(TOKEN);
    await page.getByRole("button", { name: "Connect and sync" }).click();
  }

  /** A team of `user` with Rosalind imported. */
  function seedRosalind(backend: FakeBackend, user: SeedUser) {
    const team = seedTeam(backend, user);
    const connection = backend.db.insert("people_profile_connections", { team_id: team.id, created_by: user.id });
    const profile = backend.db.insert("people_profiles", {
      connection_id: connection.id,
      team_id: team.id,
      display_name: "Rosalind",
      external_person_id: crypto.randomUUID(),
    });
    const version = backend.db.insert("people_profile_versions", {
      people_profile_id: profile.id,
      external_profile_id: crypto.randomUUID(),
      schema_version: 1,
      version: 1,
    });
    backend.db.update("people_profiles", { id: profile.id }, { current_version_id: version.id });
    return { profile, version };
  }

  test("People Cloner is connected, and a profile read", async ({ app, backend, user }) => {
    seedTeam(backend, user);
    backend.answers.people = people;
    await connect(app);
    await done(app, "People Cloner connected and synchronized");
    await expect(app.getByText("Token pc_live_0123…")).toBeVisible();
    await app.getByRole("button", { name: /Rosalind/ }).click();
    await expect(app.getByRole("heading", { name: "Rosalind" })).toBeVisible();
    await expect(app.getByRole("main").getByRole("heading", { level: 3 })).toHaveText(["Start here", "Writing style"]);
    await app.getByRole("button", { name: "Writing style" }).click();
    await expect(app.getByText("Short sentences.")).toBeVisible();
  });

  test("a token People Cloner rejects is told in the dialog", async ({ app, backend, consoleErrors, user }) => {
    consoleErrors.push(failedRequest(400, "Bad Request"));
    seedTeam(backend, user);
    backend.answers.people = null;
    await connect(app);
    await expect(app.getByRole("alert")).toHaveText("The request could not be completed. Please try again.");
    await expect(app.getByLabel("Integration token")).toHaveValue("");
    expect(backend.db.rows("people_profile_connections")).toEqual([]);
  });

  test("a sync brings in who is new", async ({ app, backend, user }) => {
    seedRosalind(backend, user);
    backend.answers.people = [{ name: "Marie", files: {} }];
    await app.goto("/people-profiles");
    await app.getByRole("button", { name: "Sync now" }).click();
    await done(app, "Sync complete");
    const names = app.getByRole("main").getByRole("heading", { level: 3 });
    await expect(names).toHaveText(["Marie", "Rosalind"]);
    await app.getByLabel("Search People Profiles").fill("rosa");
    await expect(names).toHaveText(["Rosalind"]);
  });

  test("disconnecting makes profiles and the campaigns that use them unavailable", async ({ app, backend, user }) => {
    const { version } = seedRosalind(backend, user);
    const campaign = seedCampaign(backend, user, { people_profile_version_id: version.id });
    await app.goto("/people-profiles");
    await app.getByRole("button", { name: "Disconnect" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
    await expect(
      app.getByText(/^The stored token and all synchronized profile files were deleted here[.]/),
    ).toBeVisible();
    expect(backend.db.one("people_profile_connections", {}).status).toBe("disconnected");

    await app.goto(`/campaigns/${campaign.id}`);
    await expect(app.getByText("Content Voice source unavailable")).toBeVisible();
    await expect(app.getByRole("button", { name: "Generate", exact: true })).toBeDisabled();
  });

  test("a campaign is created in the voice of a profile", async ({ app, backend, user }) => {
    const { profile, version } = seedRosalind(backend, user);
    const { avatar_id, product_id } = seedCampaign(backend, user);
    await app.goto(`/people-profiles/${profile.id}`);
    await app.getByRole("button", { name: "Use in new campaign" }).click();
    await app.getByRole("button", { name: "New Campaign" }).click();
    const wizard = app.getByRole("dialog", { name: "New Campaign" });
    const next = wizard.getByRole("button", { name: "Next" });
    await wizard.getByRole("button", { name: /^Busy Bella/ }).click();
    await next.click();
    await wizard.getByRole("button", { name: /^Rosalind/ }).click();
    await next.click();
    await wizard.getByRole("button", { name: /^Table Tamer/ }).click();
    await next.click();
    await wizard.getByPlaceholder("e.g. Q1 Lead Gen Blitz").fill("In her words");
    for (let step = 0; step < 4; step += 1) await next.click();
    await expect(wizard.getByText("Rosalind (v1)")).toBeVisible();
    await wizard.getByRole("button", { name: "Create Campaign" }).click();
    await done(app, "Campaign created!");
    expect(backend.db.one("campaigns", { name: "In her words" })).toMatchObject({
      avatar_id,
      product_id,
      people_profile_version_id: version.id,
      people_profile_access_status: "active",
    });
    await expect(app.getByText("Rosalind (v1)")).toBeVisible();
  });
});
