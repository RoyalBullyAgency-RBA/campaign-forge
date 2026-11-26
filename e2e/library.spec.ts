// The dashboard, and what campaigns are made from: avatars, products and brand kits.
import type { Page } from "@playwright/test";
import { PNG } from "./fake/storage";
import { asAccount, seedAsset, seedAvatar, seedCampaign, seedJob, seedProduct, seedTeam } from "./seed";
import { expect, test, toast } from "./test";

/** Opens the menu of the only card on the page. */
async function choose(page: Page, action: string) {
  await page.getByRole("main").locator("button[aria-haspopup=menu]").click();
  await page.getByRole("menuitem", { name: action }).click();
}

const activity = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

test.describe("dashboard", () => {
  test("counts what the user has and lists the latest", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user, { status: "completed", latest_zip_status: "ready" });
    seedCampaign(backend, user, {
      avatar_id: campaign.avatar_id,
      product_id: campaign.product_id,
      name: "Autumn Launch",
    });
    seedJob(backend, user, { status: "running" });
    seedJob(backend, user, { status: "succeeded" });
    await app.goto("/dashboard");
    const counts = { Avatars: "1", Products: "1", Campaigns: "2", Completed: "1", "Active Jobs": "1" };
    for (const [label, count] of Object.entries(counts)) {
      const card = app.getByRole("main").getByText(label, { exact: true }).first().locator("xpath=../..");
      await expect(card.getByRole("paragraph")).toHaveText(count);
    }
    await expect(app.getByRole("button", { name: /^Autumn Launch .*Draft$/ })).toBeVisible();
    await expect(app.getByRole("button", { name: /Campaign Generate Full .*Running$/ })).toBeVisible();

    await app.getByRole("button", { name: /^Spring Launch .*Completed$/ }).click();
    await expect(app).toHaveURL(new RegExp(`/campaigns/${campaign.id}$`));
  });

  test("shows a new user the first steps until they are dismissed", async ({ app }) => {
    await app.goto("/dashboard");
    await expect(app.getByRole("heading", { name: /^Welcome to / })).toBeVisible();
    await app.getByRole("button", { name: "Dismiss onboarding" }).click();
    await expect(app.getByRole("heading", { name: /^Welcome to / })).toBeHidden();
    await app.reload();
    await expect(app.getByRole("heading", { name: "Campaign Workflow" })).toBeVisible();
    await expect(app.getByRole("heading", { name: /^Welcome to / })).toBeHidden();
  });

  test("a notification comes in, and is read", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    await app.goto("/dashboard");
    await expect.poll(() => backend.realtime.isListening("notifications")).toBe(true);
    // The counts read at the start would overwrite the one that comes in.
    await backend.settle();
    backend.db.insert("notifications", {
      user_id: user.id,
      type: "member_campaign_complete",
      title: "Campaign Completed",
      message: "Grace completed campaign: Compiler Week",
      data: { campaign_id: campaign.id },
    });
    await expect(toast(app, "Campaign Completed")).toBeVisible();
    const bell = app.getByRole("button", { name: "Notifications" });
    await expect(bell).toHaveText("1");
    await bell.click();
    await app
      .getByRole("listitem")
      .getByRole("button", { name: /^Campaign Completed/ })
      .click();
    await expect(app).toHaveURL(new RegExp(`/campaigns/${campaign.id}$`));
    await expect(bell).toHaveText("");
    expect(backend.db.rows("notifications").map(({ read }) => read)).toEqual([true]);
  });
});

test.describe("avatars", () => {
  test("one is created", async ({ app, backend, user }) => {
    await app.goto("/avatars");
    await app.getByRole("button", { name: "Create Avatar" }).click();
    const form = app.getByRole("dialog", { name: "Create Avatar" });
    await form.getByPlaceholder("e.g. Tech-Savvy Entrepreneur").fill("Busy Bella");
    await form.getByPlaceholder("e.g. SaaS, E-commerce").fill("Hospitality");
    const pains = form.getByPlaceholder("e.g. Too many tools, No automation");
    await pains.fill("No-shows");
    await pains.press("Enter");
    await form.getByRole("button", { name: "Create Avatar" }).click();
    await activity(app, "Avatar created");
    await expect(form).toBeHidden();
    await expect(app.getByRole("heading", { name: "Busy Bella" })).toBeVisible();
    await expect(app.getByText("No-shows")).toBeVisible();
    const avatar = backend.db.one("avatars", {});
    expect(avatar).toMatchObject({
      user_id: user.id,
      name: "Busy Bella",
      industry: "Hospitality",
      audience_type: null,
      pain_points: ["No-shows"],
      notes: null,
    });
    await expect
      .poll(() => backend.db.rows("activity_logs"))
      .toMatchObject([{ actor_user_id: user.id, entity_type: "avatar", entity_id: avatar.id, action: "created" }]);
  });

  test("one without a name is not saved", async ({ app, backend }) => {
    await app.goto("/avatars");
    await app.getByRole("button", { name: "New Avatar" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Create Avatar" }).click();
    const problem = app.getByRole("dialog", { name: "Submission failed" });
    await expect(problem.getByText("name: Name is required")).toBeVisible();
    expect(backend.db.rows("avatars")).toEqual([]);
  });

  test("the AI fills in a sample", async ({ app, backend }) => {
    await app.goto("/avatars");
    await app.getByRole("button", { name: "New Avatar" }).click();
    await app.getByRole("button", { name: "AI Fill Sample" }).click();
    await expect(app.getByPlaceholder("e.g. Tech-Savvy Entrepreneur")).toHaveValue("Sample Sam");
    await expect(app.getByRole("dialog").getByText("Empty tables")).toBeVisible();
    expect(backend.callsTo("generate-sample-data")).toEqual([{ type: "avatar" }]);
  });

  test("the AI guide's suggestions are applied", async ({ app, backend }) => {
    backend.answers.formGuide = {
      message: "How about this?",
      suggestions: [
        { field: "name", label: "Name", value: "Guided Gus" },
        { field: "industry", label: "Industry", value: "Catering" },
      ],
    };
    await app.goto("/avatars");
    await app.getByRole("button", { name: "New Avatar" }).click();
    const input = app.getByPlaceholder("Describe your business or goals…");
    await input.fill("Caterers");
    await input.press("Enter");
    await expect(app.getByText("How about this?")).toBeVisible();
    await app.getByRole("button", { name: "Apply All 2 Fields" }).click();
    await expect(app.getByPlaceholder("e.g. Tech-Savvy Entrepreneur")).toHaveValue("Guided Gus");
    await expect(app.getByPlaceholder("e.g. SaaS, E-commerce")).toHaveValue("Catering");
    expect(backend.callsTo("ai-form-guide")).toEqual([
      { formType: "avatar", messages: [{ role: "user", content: "Caterers" }], currentValues: {} },
    ]);
  });

  test("one is edited from its card", async ({ app, backend, user }) => {
    const avatar = seedAvatar(backend, user);
    await app.goto("/avatars");
    await choose(app, "Edit");
    const name = app.getByPlaceholder("e.g. Tech-Savvy Entrepreneur");
    await expect(name).toHaveValue("Busy Bella");
    await name.fill("Calm Bella");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await activity(app, "Avatar updated");
    await expect(app.getByRole("heading", { name: "Calm Bella" })).toBeVisible();
    expect(backend.db.one("avatars", { id: avatar.id })).toMatchObject({ name: "Calm Bella", industry: "Hospitality" });
  });

  test("one is edited on its own page", async ({ app, backend, user }) => {
    const avatar = seedAvatar(backend, user);
    await app.goto(`/avatars/${avatar.id}`);
    await app.getByRole("button", { name: "Edit", exact: true }).click();
    await app.getByPlaceholder("e.g. B2B, B2C, DTC").fill("B2C");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await activity(app, "Avatar updated");
    await expect(app.getByText("Hospitality · B2C")).toBeVisible();
    expect(backend.db.one("avatars", { id: avatar.id }).audience_type).toBe("B2C");
  });

  test("one is duplicated", async ({ app, backend, user }) => {
    seedAvatar(backend, user);
    await app.goto("/avatars");
    await choose(app, "Duplicate");
    await activity(app, "Avatar duplicated");
    await expect(app.getByRole("heading", { name: "Busy Bella (Copy)" })).toBeVisible();
    expect(backend.db.rows("avatars").map(({ name }) => name)).toEqual(["Busy Bella", "Busy Bella (Copy)"]);
  });

  test("deleting one warns of the campaigns that go with it", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    seedAsset(backend, campaign);
    await app.goto("/avatars");
    await choose(app, "Delete");
    await expect(app.getByRole("alertdialog")).toContainText("1 campaign(s) use this avatar");
    await app.getByRole("button", { name: "Delete Avatar & Affect 1 Campaign(s)" }).click();
    await activity(app, "Avatar deleted");
    await expect(app.getByRole("heading", { name: "No avatars yet" })).toBeVisible();
    expect(backend.callsTo("delete-avatar")).toEqual([{ avatar_id: campaign.avatar_id }]);
    expect(backend.db.rows("campaigns")).toEqual([]);
    expect(backend.db.rows("campaign_assets")).toEqual([]);
  });

  test("deleting one can be cancelled", async ({ app, backend, user }) => {
    seedAvatar(backend, user);
    await app.goto("/avatars");
    await choose(app, "Delete");
    await expect(app.getByRole("alertdialog")).toContainText("This avatar is not used by any campaigns.");
    await app.getByRole("button", { name: "Cancel" }).click();
    await expect(app.getByRole("alertdialog")).toBeHidden();
    expect(backend.db.rows("avatars")).toHaveLength(1);
  });

  test("they are searched and sorted", async ({ app, backend, user }) => {
    for (const name of ["Busy Bella", "Anxious Al", "Calm Cleo"]) seedAvatar(backend, user, { name });
    await app.goto("/avatars");
    const names = app.getByRole("main").getByRole("heading", { level: 3 });
    await expect(names).toHaveText(["Calm Cleo", "Anxious Al", "Busy Bella"]);
    await app.getByRole("combobox").click();
    await app.getByRole("option", { name: "Name A–Z" }).click();
    await expect(names).toHaveText(["Anxious Al", "Busy Bella", "Calm Cleo"]);
    await app.getByPlaceholder("Search avatars...").fill("bella");
    await expect(names).toHaveText(["Busy Bella"]);
    await app.getByPlaceholder("Search avatars...").fill("nobody");
    await expect(app.getByRole("heading", { name: "No results" })).toBeVisible();
  });

  test("a context file is uploaded, read and deleted", async ({ app, backend, user }) => {
    const avatar = seedAvatar(backend, user);
    await app.goto(`/avatars/${avatar.id}`);
    await app.getByRole("button", { name: "Open Avatar Files" }).click();
    const file = { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("She likes quiet") };
    await app.getByRole("dialog").locator("input[type=file]").setInputFiles(file);
    await activity(app, "File uploaded");
    await expect(app.getByRole("dialog").getByText("notes.txt")).toBeVisible();
    await expect
      .poll(() => backend.db.one("avatar_files", {}))
      .toMatchObject({
        avatar_id: avatar.id,
        extraction_status: "complete",
        extracted_text: "She likes quiet",
      });
    expect(backend.storage.paths("avatar-files")).toEqual([backend.db.one("avatar_files", {}).file_path]);

    await app.getByRole("dialog").getByRole("button", { name: "More" }).click();
    await app.getByRole("menuitem", { name: "Delete" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await activity(app, "File deleted");
    expect(backend.db.rows("avatar_files")).toEqual([]);
    expect(backend.storage.paths("avatar-files")).toEqual([]);
  });

  test("an owner sees the team's, and shares their own", async ({ app, backend, user }) => {
    const grace = asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });
    seedTeam(backend, user, [grace]);
    const avatar = seedAvatar(backend, user);
    seedAvatar(backend, grace, { name: "Member Mo" });
    await app.goto("/avatars");
    await expect(app.getByRole("heading", { name: "Member: Grace Hopper" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Member Mo" })).toBeVisible();
    await app.getByRole("tab", { name: "Mine" }).click();
    await expect(app.getByRole("heading", { name: "Member Mo" })).toBeHidden();

    await app.getByTitle("Share with team").click();
    const share = app.getByRole("dialog", { name: "Share Busy Bella" });
    await share.getByRole("switch").click();
    await share.getByRole("button", { name: "Done" }).click();
    await activity(app, "Sharing updated");
    expect(backend.db.one("asset_shares", {})).toMatchObject({
      resource_type: "avatar",
      resource_id: avatar.id,
      shared_by: user.id,
      shared_with: grace.id,
    });
  });
});

test.describe("products", () => {
  test("one is created", async ({ app, backend, user }) => {
    await app.goto("/products");
    await app.getByRole("button", { name: "Add Product" }).click();
    const form = app.getByRole("dialog", { name: "Create Product" });
    await form.getByRole("button", { name: "Create Product" }).click();
    await expect(form.getByText("Name is required")).toBeVisible();
    await expect(form.getByText("Description is required")).toBeVisible();

    await form.getByPlaceholder("e.g. Growth Suite Pro").fill("Table Tamer");
    await form.getByPlaceholder("What does this product do? Who is it for?").fill("Fills empty tables.");
    await form.getByPlaceholder("e.g. $97/mo, Free trial").fill("$49/mo");
    await form.getByRole("button", { name: "Create Product" }).click();
    await activity(app, "Product created");
    await expect(app.getByRole("heading", { name: "Table Tamer" })).toBeVisible();
    await expect(app.getByText("$49/mo")).toBeVisible();
    expect(backend.db.one("products", {})).toMatchObject({
      user_id: user.id,
      name: "Table Tamer",
      category: null,
      description: "Fills empty tables.",
      pricing: "$49/mo",
    });
  });

  test("one is edited from its card", async ({ app, backend, user }) => {
    const product = seedProduct(backend, user);
    await app.goto("/products");
    await choose(app, "Edit");
    await app.getByPlaceholder("e.g. SaaS, Course, Service").fill("Course");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await activity(app, "Product updated");
    await expect(app.getByText("Course", { exact: true })).toBeVisible();
    expect(backend.db.one("products", { id: product.id })).toMatchObject({ name: "Table Tamer", category: "Course" });
  });

  test("one is edited on its own page", async ({ app, backend, user }) => {
    const product = seedProduct(backend, user);
    await app.goto(`/products/${product.id}`);
    await app.getByRole("button", { name: "Edit", exact: true }).click();
    await app.getByPlaceholder("Unique selling proposition").fill("No phone calls");
    await app.getByRole("button", { name: "Save Changes" }).click();
    await activity(app, "Product updated");
    await expect(app.getByRole("heading", { name: "Unique Selling Proposition" })).toBeVisible();
    expect(backend.db.one("products", { id: product.id }).usp).toBe("No phone calls");
  });

  test("one is duplicated", async ({ app, backend, user }) => {
    seedProduct(backend, user);
    await app.goto("/products");
    await choose(app, "Duplicate");
    await activity(app, "Product duplicated");
    await expect(app.getByRole("heading", { name: "Table Tamer (Copy)" })).toBeVisible();
    expect(backend.db.rows("products")).toHaveLength(2);
  });

  test("one is deleted", async ({ app, backend, user }) => {
    seedProduct(backend, user);
    await app.goto("/products");
    await choose(app, "Delete");
    await app.getByRole("button", { name: "Delete Product" }).click();
    await activity(app, "Product deleted");
    await expect(app.getByRole("heading", { name: "No products yet" })).toBeVisible();
    expect(backend.db.rows("products")).toEqual([]);
    await expect
      .poll(() => backend.db.rows("activity_logs"))
      .toMatchObject([
        // Closing the dialog forgets which one it was before the log is written.
        { entity_type: "product", entity_id: null, action: "deleted" },
      ]);
  });

  test("a team member sees the owner's and cannot change them", async ({ app, backend, user }) => {
    const grace = asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });
    seedTeam(backend, grace, [user]);
    seedProduct(backend, grace);
    await app.goto("/products");
    await expect(app.getByText("You're viewing Grace Hopper's products.")).toBeVisible();
    await expect(app.getByText("View Only")).toBeVisible();
    await expect(app.getByRole("button", { name: "New Product" })).toBeHidden();
    await expect(app.getByRole("main").locator("button[aria-haspopup=menu]")).toHaveCount(0);
  });
});

test.describe("brand kits", () => {
  test("one is created with its logo and colours", async ({ app, backend, user }) => {
    await app.goto("/brand-kit");
    await app.getByRole("button", { name: "Create Brand Kit" }).click();
    const form = app.getByRole("dialog", { name: "Create Brand Kit" });
    await form.getByPlaceholder("Acme Co.").fill("Acme");
    await form.getByPlaceholder("Built for makers.").fill("Made by hand");
    await form.locator("input[type=file]").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await form.getByPlaceholder("#0ea5e9").fill("#AA3300");
    await form.getByRole("button", { name: "Add color" }).click();
    await form.getByLabel("Set as default brand kit").check();
    await form.getByRole("button", { name: "Create", exact: true }).click();
    await activity(app, "Brand kit created");
    await expect(app.getByRole("heading", { name: "Acme" })).toBeVisible();
    await expect(app.getByText("Default", { exact: true })).toBeVisible();
    await expect(app.getByTitle("#aa3300")).toBeVisible();
    const kit = backend.db.one("brand_kits", {});
    expect(kit).toMatchObject({
      owner_id: user.id,
      name: "Acme",
      tagline: "Made by hand",
      colors: ["#aa3300"],
      fonts: { heading: "Inter", body: "Inter" },
      is_default: true,
    });
    expect(backend.storage.paths("brand-assets")).toEqual([kit.logo_path]);
    await expect(app.getByRole("main").locator("img")).toHaveJSProperty("naturalWidth", 1);
  });

  test("one is edited", async ({ app, backend, user }) => {
    backend.db.insert("brand_kits", { owner_id: user.id, name: "Acme", tagline: "Old", fonts: { heading: "Lora" } });
    await app.goto("/brand-kit");
    await app.getByRole("button", { name: "Edit" }).click();
    const form = app.getByRole("dialog", { name: "Edit Brand Kit" });
    await expect(form.getByPlaceholder("Acme Co.")).toHaveValue("Acme");
    await form.getByPlaceholder("Built for makers.").fill("New");
    await form.getByRole("button", { name: "Save" }).click();
    await activity(app, "Brand kit updated");
    await expect(app.getByText("New", { exact: true })).toBeVisible();
    expect(backend.db.one("brand_kits", {})).toMatchObject({
      tagline: "New",
      fonts: { heading: "Lora", body: "Inter" },
    });
  });

  test("another becomes the default, and is the only one", async ({ app, backend, user }) => {
    backend.db.insert("brand_kits", { owner_id: user.id, name: "Acme", is_default: true });
    backend.db.insert("brand_kits", { owner_id: user.id, name: "Bolt" });
    await app.goto("/brand-kit");
    await app.getByRole("button", { name: "Set default" }).click();
    await activity(app, "Default brand kit updated");
    await expect(app.getByRole("main").getByRole("heading", { level: 3 })).toHaveText(["Bolt", "Acme"]);
    expect(backend.db.rows("brand_kits", { is_default: true }).map(({ name }) => name)).toEqual(["Bolt"]);
  });

  test("one is deleted, and its campaigns stay", async ({ app, backend, user }) => {
    const kit = backend.db.insert("brand_kits", { owner_id: user.id, name: "Acme" });
    const campaign = seedCampaign(backend, user, { brand_kit_id: kit.id });
    await app.goto("/brand-kit");
    await app.getByRole("button", { name: "Delete" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await activity(app, "Brand kit deleted");
    await expect(app.getByRole("heading", { name: "No brand kits yet" })).toBeVisible();
    expect(backend.db.one("campaigns", { id: campaign.id }).brand_kit_id).toBeNull();
  });
});
