import type { Page } from "@playwright/test";
import type { FakeBackend } from "./fake/backend";
import { asAccount, seedAsset, seedCampaign, seedJob, seedProduct, seedTeam, type SeedUser } from "./seed";
import { expect, failedRequest, test as base, toast } from "./test";

const done = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

interface Fixtures {
  grace: SeedUser;
}

/** `user` is an admin, and `grace` is not. */
const test = base.extend<Fixtures>({
  user: async ({ backend }, provide) => {
    await provide(asAccount(backend, { email: "root@example.com", full_name: "Root Admin", role: "admin" }));
  },
  grace: async ({ backend }, provide) => {
    await provide(asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" }));
  },
});

const row = (page: Page, text: string) => page.getByRole("row").filter({ hasText: text });

test("the dashboard counts everyone's work and ranks them", async ({ app, backend, grace }) => {
  const campaign = seedCampaign(backend, grace, { status: "completed", name: "Compiler Week" });
  seedJob(backend, grace, { campaign_id: campaign.id, status: "failed", last_error: "AI gateway error 500" });
  await app.goto("/admin");
  for (const [label, count] of Object.entries({ "Total Users": "2", "Total Campaigns": "1", "Running Jobs": "0" })) {
    const card = app.getByText(label, { exact: true }).locator("xpath=../..");
    await expect(card.getByRole("paragraph")).toHaveText(count);
  }
  await expect(app.getByText("Compiler Week")).toBeVisible();
  await expect(row(app, "Grace Hopper").first()).toContainText("grace@example.com");
  await app.getByRole("button", { name: "All Time" }).click();
  await expect(row(app, "Grace Hopper").first()).toBeVisible();
});

test.describe("users", () => {
  test("one is promoted and demoted", async ({ app, backend, grace, user }) => {
    await app.goto("/admin/users");
    await app.getByPlaceholder("Search by name or email...").fill("grace");
    await expect(app.getByRole("row")).toHaveCount(2);
    await row(app, "Grace Hopper").getByRole("button", { name: "Promote" }).click();
    await done(app, "User role updated");
    await row(app, "Grace Hopper").getByRole("button", { name: "Demote" }).click();
    await expect.poll(() => backend.db.one("profiles", { id: grace.id }).role).toBe("user");
    await expect
      .poll(() => backend.db.rows("activity_logs").map(({ action }) => action))
      .toEqual(["promote_to_admin", "demote_to_user"]);
    expect(backend.db.rows("activity_logs")[0]).toMatchObject({ actor_user_id: user.id, entity_type: "user" });
  });

  test("one's own page shows their work, and promotes them", async ({ app, backend, grace }) => {
    const campaign = seedCampaign(backend, grace, { name: "Compiler Week" });
    seedJob(backend, grace, { campaign_id: campaign.id, status: "failed", last_error: "Boom" });
    await app.goto("/admin/users");
    await row(app, "Grace Hopper").getByRole("button").last().click();
    await expect(app).toHaveURL(new RegExp(`/admin/users/${grace.id}$`));
    await expect(row(app, "Compiler Week")).toBeVisible();
    await app.getByRole("tab", { name: "Avatars & Products" }).click();
    await expect(app.getByText("Busy Bella")).toBeVisible();
    await app.getByRole("tab", { name: "Jobs" }).click();
    await expect(app.getByText("Boom")).toBeVisible();
    await app.getByRole("button", { name: "Promote to Admin" }).click();
    await done(app, "Role updated");
    await expect(app.getByRole("button", { name: "Demote to User" })).toBeVisible();
    expect(backend.db.one("profiles", { id: grace.id }).role).toBe("admin");
  });
});

test("a campaign is found by its owner, inspected and deleted", async ({ app, backend, grace }) => {
  const campaign = seedCampaign(backend, grace, { name: "Compiler Week" });
  seedAsset(backend, campaign);
  await app.goto("/admin/campaigns");
  await app.getByPlaceholder("Search campaigns...").fill("nobody");
  await expect(app.getByRole("heading", { name: "No campaigns" })).toBeVisible();
  await app.getByPlaceholder("Search campaigns...").fill("grace");
  await row(app, "Compiler Week").click();
  await expect(app.getByRole("dialog").getByText("Assets (1)")).toBeVisible();
  await app.getByRole("button", { name: "Delete Campaign" }).click();
  await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await done(app, "Campaign deleted");
  await expect(app.getByRole("heading", { name: "No campaigns" })).toBeVisible();
  expect(backend.db.rows("campaigns")).toEqual([]);
  expect(backend.db.rows("campaign_assets")).toEqual([]);
});

test.describe("jobs", () => {
  test("a failed one is queued again", async ({ app, backend, grace }) => {
    seedJob(backend, grace, { status: "dead_letter", last_error: "Boom", attempts: 10 });
    await app.goto("/admin/jobs");
    await expect(app.getByRole("tab", { name: "Dead Letter (1)" })).toBeVisible();
    await row(app, "Grace Hopper").click();
    await app.getByRole("dialog").getByRole("button", { name: "Re-queue" }).click();
    await done(app, "Job re-queued");
    expect(backend.db.one("automation_jobs", {})).toMatchObject({ status: "queued", attempts: 0, last_error: null });
  });

  test("all failed ones are queued again, and no others", async ({ app, backend, grace }) => {
    for (const status of ["failed", "dead_letter", "succeeded"]) seedJob(backend, grace, { status });
    await app.goto("/admin/jobs");
    await app.getByRole("button", { name: "Retry All" }).click();
    await done(app, "All failed jobs re-queued");
    expect(backend.db.rows("automation_jobs").map(({ status }) => status)).toEqual(["queued", "queued", "succeeded"]);
  });

  test("they are all cleared with their logs", async ({ app, backend, grace }) => {
    const job = seedJob(backend, grace);
    backend.db.insert("generation_logs", {
      user_id: grace.id,
      automation_job_id: job.id,
      event_type: "started",
      message: "Off we go",
    });
    await app.goto("/admin/jobs");
    await app.getByRole("button", { name: "Clear" }).click();
    await done(app, "All jobs and related logs cleared");
    await expect(app.getByRole("heading", { name: "No jobs" })).toBeVisible();
    expect(backend.db.rows("automation_jobs")).toEqual([]);
    expect(backend.db.rows("generation_logs")).toEqual([]);
  });
});

test("activity is searched and filtered", async ({ app, backend, grace }) => {
  const log = (entity_type: string, action: string) =>
    backend.db.insert("activity_logs", { actor_user_id: grace.id, entity_type, action, metadata: { from: "here" } });
  log("campaign", "zip_downloaded");
  log("avatar", "created");
  await app.goto("/admin/activity");
  await expect(app.getByText("Zip Downloaded")).toBeVisible();
  await app.getByPlaceholder("Search actions, users, metadata...").fill("zip");
  await expect(app.getByText("Created", { exact: true })).toBeHidden();
  await app.getByPlaceholder("Search actions, users, metadata...").fill("");
  await app.getByRole("combobox").click();
  await app.getByRole("option", { name: "Avatar" }).click();
  await expect(app.getByText("Created", { exact: true })).toBeVisible();
  await expect(app.getByText("Zip Downloaded")).toBeHidden();
});

test("exports and uploads are listed", async ({ app, backend, grace }) => {
  const campaign = seedCampaign(backend, grace, { name: "Compiler Week", latest_zip_status: "ready" });
  backend.db.insert("campaign_inputs", {
    campaign_id: campaign.id,
    user_id: grace.id,
    input_type: "logo",
    file_name: "logo.png",
    file_path: "logo.png",
    size_bytes: 2048,
  });
  await app.goto("/admin/storage");
  await expect(row(app, "Compiler Week")).toContainText("Ready");
  await app.getByRole("tab", { name: "Uploaded Files (1)" }).click();
  await expect(row(app, "logo.png")).toContainText("2.0 KB");
});

test.describe("prompts", () => {
  const seedPrompt = ({ db }: FakeBackend) =>
    db.insert("ai_prompts", {
      prompt_key: "ad_copy",
      category: "text_generation",
      title: "Ad Copy",
      user_prompt: "Write an ad",
    });

  test("one is changed", async ({ app, backend }) => {
    seedPrompt(backend);
    await app.goto("/admin/prompts");
    await app.getByText("Ad Copy", { exact: true }).click();
    await app.getByRole("switch").click();
    const text = app.getByRole("tabpanel").getByRole("textbox").nth(1);
    await expect(text).toHaveValue("Write an ad");
    await text.fill("Write a short ad");
    await app.getByRole("button", { name: "Save Prompt" }).click();
    await done(app, "Prompt saved successfully");
    expect(backend.db.one("ai_prompts", {})).toMatchObject({
      user_prompt: "Write a short ad",
      system_prompt: null,
      is_active: false,
    });
  });

  test("one is tried out", async ({ app, backend }) => {
    seedPrompt(backend);
    await app.goto("/admin/prompts");
    await app.getByText("Ad Copy", { exact: true }).click();
    await app.getByRole("button", { name: /^Test this prompt/ }).click();
    await app.getByRole("button", { name: "Run Test" }).click();
    await expect(app.getByText("A tested answer")).toBeVisible();
    expect(backend.callsTo("test-prompt")).toMatchObject([{ user_prompt: "Write an ad" }]);
  });
});

test.describe("teams", () => {
  test("an admin joins one, adds a product and leaves", async ({ app, backend, grace, user }) => {
    const team = seedTeam(backend, grace);
    seedProduct(backend, grace);
    await app.goto("/admin/teams");
    await row(app, "Acme").getByRole("button", { name: "Join" }).click();
    await done(app, "Joined team");
    expect(backend.db.one("team_members", {})).toMatchObject({ user_id: user.id, join_source: "admin_support" });

    await row(app, "Acme").click();
    await expect(app).toHaveURL(new RegExp(`/admin/teams/${team.id}$`));
    await app.getByRole("tab", { name: "Products" }).click();
    await expect(row(app, "Table Tamer")).toBeVisible();
    await app
      .getByRole("tabpanel")
      .getByRole("button", { name: /Product/ })
      .click();
    const form = app.getByRole("dialog", { name: "Create product for Acme" });
    await form.getByPlaceholder("e.g. Growth Suite Pro").fill("Seat Saver");
    await form.getByPlaceholder("What does this product do? Who is it for?").fill("Saves seats.");
    await form.getByRole("button", { name: "Create Product" }).click();
    await done(app, "Product created for team");
    await expect(row(app, "Seat Saver")).toBeVisible();
    expect(backend.db.one("products", { name: "Seat Saver" }).user_id).toBe(grace.id);

    await app.getByRole("button", { name: "Leave" }).click();
    await app
      .getByRole("alertdialog")
      .getByRole("button", { name: /^Leave/ })
      .click();
    await done(app, "Left team");
    expect(backend.db.rows("team_members")).toEqual([]);
  });

  test("one that is not there says so", async ({ app, consoleErrors }) => {
    consoleErrors.push(failedRequest(406, "Not Acceptable"));
    await app.goto(`/admin/teams/${crypto.randomUUID()}`);
    await expect(app.getByRole("heading", { name: "Team not found" })).toBeVisible();
  });
});

test.describe("settings", () => {
  test("maintenance is turned on", async ({ app, backend }) => {
    await app.goto("/admin/settings");
    await app.getByRole("switch").click();
    await done(app, "Setting saved");
    await expect(app.getByRole("switch")).toBeChecked();
    expect(backend.db.one("app_settings", {})).toMatchObject({ key: "maintenance_mode", value: true });
  });

  test("saving enforces the shown campaign limit when none is stored", async ({ app, backend }) => {
    await app.goto("/admin/settings");
    await expect(app.getByRole("spinbutton")).toHaveValue("50");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await expect.poll(() => backend.db.find("app_settings", { key: "max_campaigns_per_user" })?.value).toBe(50);
    await backend.settle();
    expect(backend.db.find("app_settings", { key: "leonardo_style_id" })).toBeUndefined();
    expect(backend.db.find("app_settings", { key: "support_email" })).toBeUndefined();
  });

  test("the general settings are saved", async ({ app, backend }) => {
    backend.db.insert("app_settings", { key: "max_campaigns_per_user", value: 3 });
    await app.goto("/admin/settings");
    const limit = app.locator("input[type=number]");
    await expect(limit).toHaveValue("3");
    await limit.fill("5");
    await app.getByPlaceholder("111dc692-d470-4eec-b791-3475abac4c46").fill("style-1");
    await app.getByPlaceholder("support@example.com").fill("help@example.com");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await expect(toast(app, "Setting saved").first()).toBeVisible();
    const value = (key: string) => backend.db.find("app_settings", { key })?.value;
    await expect.poll(() => value("support_email")).toBe("help@example.com");
    await expect.poll(() => value("leonardo_style_id")).toBe("style-1");
    await expect.poll(() => value("max_campaigns_per_user")).toBe(5);
  });

  test("an emptied setting goes back to its default", async ({ app, backend }) => {
    backend.db.insert("app_settings", { key: "leonardo_style_id", value: "style-1" });
    backend.db.insert("app_settings", { key: "support_email", value: "help@example.com" });
    await app.goto("/admin/settings");
    await app.getByPlaceholder("111dc692-d470-4eec-b791-3475abac4c46").fill("");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await expect(toast(app, "Setting saved").first()).toBeVisible();
    await expect.poll(() => backend.db.find("app_settings", { key: "leonardo_style_id" })).toBeUndefined();
    expect(backend.db.one("app_settings", { key: "support_email" }).value).toBe("help@example.com");
    await app.reload();
    await expect(app.getByPlaceholder("111dc692-d470-4eec-b791-3475abac4c46")).toHaveValue("111dc692-d470-4eec-b791-3475abac4c46");

    await app.getByRole("spinbutton").fill("42");
    const save = app.getByRole("button", { name: "Save Changes" });
    await save.click();
    await expect.poll(() => backend.db.find("app_settings", { key: "max_campaigns_per_user" })?.value).toBe(42);
    await expect(save).toBeEnabled();
    await backend.settle();
    expect(backend.db.find("app_settings", { key: "leonardo_style_id" })).toBeUndefined();
  });
});
