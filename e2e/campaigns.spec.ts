import type { Page } from "@playwright/test";
import type { FakeBackend } from "./fake/backend";
import type { Row } from "./fake/schema";
import { PNG } from "./fake/storage";
import { asAccount, seedAsset, seedAvatar, seedCampaign, seedJob, seedProduct, seedTeam, type SeedUser } from "./seed";
import { expect, failedRequest, test, toast } from "./test";

const done = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

/** The box of one asset on the campaign page. */
const assetCard = (page: Page, name: string) =>
  page.getByRole("heading", { name, level: 4, exact: true }).locator("xpath=ancestor::*[.//button][1]");

async function choose(page: Page, action: string) {
  await page.getByRole("main").locator("button[aria-haspopup=menu]").click();
  await page.getByRole("menuitem", { name: action }).click();
}

/** A campaign that was generated: a brief, and social captions with an image. */
function seedGenerated(backend: FakeBackend, user: SeedUser) {
  const campaign = seedCampaign(backend, user, {
    status: "completed",
    channel_mix: ["campaign_brief", "social_captions"],
  });
  const brief = seedAsset(backend, campaign);
  const captions = seedAsset(backend, campaign, {
    asset_type: "social_captions",
    title: "Social Media Captions",
    text_content: "Spring is here",
    content: {
      captions: [
        {
          index: 1,
          primary_angle: "Spring",
          caption_text: "Spring is here",
          cta_text: "Book now",
          hashtags: ["spring"],
        },
      ],
    },
  });
  const path = `${user.id}/${campaign.id}/caption.png`;
  backend.storage.add("campaign-assets", path);
  const image = backend.db.insert("campaign_asset_images", {
    campaign_id: campaign.id,
    campaign_asset_id: captions.id,
    status: "completed",
    file_path: path,
  });
  return { campaign, brief, captions, image };
}

test.describe("campaign list", () => {
  test("a campaign is created through the wizard, and generation started", async ({ app, backend, user }) => {
    const avatar = seedAvatar(backend, user);
    const product = seedProduct(backend, user);
    const kit = backend.db.insert("brand_kits", { owner_id: user.id, name: "Acme", is_default: true });
    await app.goto("/campaigns");
    await app.getByRole("button", { name: "Create Campaign" }).click();
    const wizard = app.getByRole("dialog", { name: "New Campaign" });
    const next = wizard.getByRole("button", { name: "Next" });

    await expect(next).toBeDisabled();
    await wizard.getByRole("button", { name: "Busy Bella Hospitality" }).click();
    await next.click();
    await expect(wizard.getByText("Switch to a team workspace to use People Profiles.")).toBeVisible();
    await next.click();
    await expect(next).toBeDisabled();
    await wizard.getByRole("button", { name: "Table Tamer SaaS" }).click();
    await next.click();
    await expect(next).toBeDisabled();
    await wizard.getByPlaceholder("e.g. Q1 Lead Gen Blitz").fill("Spring Launch");
    await wizard.getByPlaceholder("What's the goal of this campaign?").fill("Fill the terrace");
    await expect(wizard.locator("select")).toHaveValue(kit.id);
    await next.click();
    await expect(wizard.getByRole("checkbox", { name: "Campaign Brief" })).toBeChecked();
    for (const type of ["CTA Variations", "Offer Variations", "Images & Prompts", "Landing Page Copy"]) {
      await wizard.getByRole("checkbox", { name: type }).click();
    }
    await wizard.getByRole("checkbox", { name: "Video Script" }).click();
    await next.click();
    await wizard.locator("input[type=file]").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
    await expect(wizard.getByText("logo.png")).toBeVisible();
    await next.click();
    await expect(wizard.getByText("You're not in a team, so no team files are available.")).toBeVisible();
    await next.click();
    await expect(wizard.getByText("Campaign Brief, Campaign Metadata, Video Script")).toBeVisible();
    await wizard.getByRole("button", { name: "Create Campaign" }).click();
    await done(app, "Campaign created!");

    const campaign = backend.db.one("campaigns", {});
    expect(campaign).toMatchObject({
      user_id: user.id,
      avatar_id: avatar.id,
      product_id: product.id,
      brand_kit_id: kit.id,
      name: "Spring Launch",
      objective: "Fill the terrace",
      channel_mix: ["campaign_brief", "metadata", "video_script"],
      status: "draft",
      people_profile_access_status: "not_selected",
    });
    const input = backend.db.one("campaign_inputs", {});
    expect(input).toMatchObject({ campaign_id: campaign.id, input_type: "logo", file_name: "logo.png" });
    expect(backend.storage.get("campaign-inputs", input.file_path)?.contentType).toBe("image/png");

    await expect(app).toHaveURL(new RegExp(`/campaigns/${campaign.id}$`));
    await expect(app.getByRole("heading", { name: "Your campaign is ready to generate!" })).toBeVisible();
    await app.getByRole("button", { name: "Generate Campaign" }).click();
    await done(app, "Generation started!");
    expect(backend.callsTo("enqueue-campaign-generation")).toEqual([{ campaign_id: campaign.id }]);
    await expect(app.getByRole("button", { name: "Stop Generating" })).toBeVisible();
    await expect(app.getByText("Generating assets... 0 of 3 complete")).toBeVisible();
    await expect(app.getByRole("heading", { level: 4 })).toHaveText([
      "Campaign Brief",
      "Campaign Metadata",
      "Video Script",
    ]);
  });

  test("a campaign over the limit is refused", async ({ app, backend, consoleErrors, user }) => {
    consoleErrors.push(failedRequest(400, "Bad Request"));
    const { avatar_id, product_id } = seedCampaign(backend, user);
    backend.db.insert("app_settings", { key: "max_campaigns_per_user", value: 1 });
    await app.goto("/campaigns");
    await choose(app, "Duplicate");
    await done(app, "Campaign limit reached (1 of 1). Contact an administrator to raise the limit.");
    expect(backend.db.rows("campaigns", { avatar_id, product_id })).toHaveLength(1);
  });

  test("one is edited from its card", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user, { objective: "Fill the terrace" });
    await app.goto("/campaigns");
    await choose(app, "Edit");
    const form = app.getByRole("dialog", { name: "Edit Campaign" });
    await form.locator("input[name=name]").fill("Summer Launch");
    await form.getByRole("button", { name: "Save" }).click();
    await done(app, "Campaign updated");
    await expect(app.getByRole("heading", { name: "Summer Launch" })).toBeVisible();
    expect(backend.db.one("campaigns", { id: campaign.id })).toMatchObject({
      name: "Summer Launch",
      objective: "Fill the terrace",
    });
  });

  test("one is duplicated as a draft", async ({ app, backend, user }) => {
    seedCampaign(backend, user, { status: "completed" });
    await app.goto("/campaigns");
    await choose(app, "Duplicate");
    await done(app, "Campaign duplicated");
    await expect(app.getByRole("heading", { name: "Spring Launch (Copy)" })).toBeVisible();
    expect(backend.db.one("campaigns", { name: "Spring Launch (Copy)" })).toMatchObject({
      status: "draft",
      channel_mix: ["campaign_brief", "video_script"],
    });
  });

  test("one is archived", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    await app.goto("/campaigns");
    await choose(app, "Archive");
    await done(app, "Campaign archived");
    await expect(app.getByRole("main").getByText("Archived", { exact: true })).toBeVisible();
    expect(backend.db.one("campaigns", { id: campaign.id }).status).toBe("archived");
  });

  test("one is deleted with its assets", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    seedAsset(backend, campaign);
    seedJob(backend, user, { campaign_id: campaign.id });
    await app.goto("/campaigns");
    await choose(app, "Delete");
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await done(app, "Campaign deleted");
    await expect(app.getByRole("heading", { name: "No campaigns yet" })).toBeVisible();
    expect(backend.db.rows("campaigns")).toEqual([]);
    expect(backend.db.rows("campaign_assets")).toEqual([]);
    expect(backend.db.rows("automation_jobs").map(({ campaign_id }) => campaign_id)).toEqual([null]);
  });

  test("they show their assets and issues, and are filtered by status", async ({ app, backend, user }) => {
    const { campaign } = seedGenerated(backend, user);
    seedJob(backend, user, { campaign_id: campaign.id, status: "failed", last_error: "AI gateway error 500" });
    const { avatar_id, product_id } = campaign;
    seedCampaign(backend, user, { avatar_id, product_id, name: "Autumn Launch" });
    await app.goto("/campaigns");
    const names = app.getByRole("main").getByRole("heading", { level: 3 });
    await expect(names).toHaveText(["Autumn Launch", "Spring Launch"]);
    await expect(app.getByText("2 assets")).toBeVisible();
    await expect(app.getByText("1 issue")).toBeVisible();
    await app.getByRole("combobox").first().click();
    await app.getByRole("option", { name: "Completed" }).click();
    await expect(names).toHaveText(["Spring Launch"]);
  });

  test("a member sees what was shared with them", async ({ app, backend, user }) => {
    const grace = asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });
    seedTeam(backend, grace, [user]);
    const campaign = seedCampaign(backend, grace, { name: "Compiler Week" });
    backend.db.insert("asset_shares", {
      resource_type: "campaign",
      resource_id: campaign.id,
      shared_by: grace.id,
      shared_with: user.id,
    });
    await app.goto("/campaigns");
    await expect(app.getByRole("button", { name: "Shared With Me (1)" })).toBeVisible();
    await expect(app.getByRole("heading", { name: "Compiler Week" })).toBeVisible();
    await expect(app.getByText("View Only")).toBeVisible();
  });
});

test.describe("campaign page", () => {
  test("shows the assets as the worker finishes them", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    await app.goto(`/campaigns/${campaign.id}`);
    await expect.poll(() => backend.realtime.isListening("campaign_assets")).toBe(true);
    await app.getByRole("button", { name: "Generate", exact: true }).click();
    await done(app, "Generation started!");
    await expect(app.getByText("Generating assets... 0 of 2 complete")).toBeVisible();

    const finish = (asset_type: string, text_content: string) =>
      backend.db.update("campaign_assets", { asset_type }, { status: "completed", text_content });
    finish("campaign_brief", "Win the spring.");
    await expect(app.getByText("Generating assets... 1 of 2 complete")).toBeVisible();
    await expect(assetCard(app, "Campaign Brief").getByText("Completed")).toBeVisible();
    await expect(assetCard(app, "Campaign Brief").getByText("Win the spring.")).toBeVisible();
    await expect(assetCard(app, "Video Script").getByText("Queued")).toBeVisible();

    finish("video_script", "Scene one.");
    backend.db.update("automation_jobs", {}, { status: "succeeded" });
    backend.db.update("campaigns", { id: campaign.id }, { status: "completed" });
    await expect(app.getByRole("button", { name: "Regenerate All" })).toBeEnabled();
    await expect(app.getByText("Scene one.")).toBeVisible();
  });

  test("refusal to generate is told", async ({ app, backend, consoleErrors, user }) => {
    consoleErrors.push(failedRequest(500, "Internal Server Error"));
    const campaign = seedCampaign(backend, user);
    backend.fail("enqueue-campaign-generation", 500, "Internal error");
    await app.goto(`/campaigns/${campaign.id}`);
    await app.getByRole("button", { name: "Generate", exact: true }).click();
    await done(app, "Edge Function returned a non-2xx status code");
    expect(backend.db.one("campaigns", {}).status).toBe("draft");
    await expect(app.getByRole("button", { name: "Generate", exact: true })).toBeEnabled();
  });

  test("generation is stopped", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user, { status: "generating" });
    seedAsset(backend, campaign, { status: "queued", text_content: null });
    seedJob(backend, user, { campaign_id: campaign.id });
    seedJob(backend, user, { campaign_id: campaign.id, status: "running" });
    await app.goto(`/campaigns/${campaign.id}`);
    await app.getByRole("button", { name: "Stop Generating" }).click();
    await done(app, "Cancelled 1 queued job(s). 1 running job(s) will finish their current task.");
    await expect(app.getByRole("button", { name: "Stop Generating" })).toBeHidden();
    expect(backend.db.one("campaigns", {}).status).toBe("draft");
    expect(backend.db.rows("automation_jobs").map(({ status }) => status)).toEqual(["dead_letter", "running"]);
  });

  test("what has no work left is marked completed", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user, { status: "generating" });
    seedAsset(backend, campaign);
    await app.goto(`/campaigns/${campaign.id}`);
    await expect.poll(() => backend.db.one("campaigns", {}).status).toBe("completed");
    await expect(app.getByRole("button", { name: "Regenerate All" })).toBeVisible();
  });

  test("one asset is regenerated", async ({ app, backend, user }) => {
    const { campaign, brief } = seedGenerated(backend, user);
    await app.goto(`/campaigns/${campaign.id}`);
    await assetCard(app, "Campaign Brief").getByRole("button", { name: "Regen" }).click();
    await done(app, "Regeneration enqueued");
    expect(backend.callsTo("regenerate-campaign-asset")).toEqual([
      { campaign_id: campaign.id, asset_type: "campaign_brief" },
    ]);
    await expect(assetCard(app, "Campaign Brief").getByText("Queued")).toBeVisible();
    await expect(assetCard(app, "Campaign Brief").getByText("v2")).toBeVisible();
    expect(backend.db.one("campaign_assets", { id: brief.id })).toMatchObject({
      text_content: null,
      version_number: 2,
    });
  });

  test("shows thumbnails, and what went wrong", async ({ app, backend, user }) => {
    const { campaign, brief } = seedGenerated(backend, user);
    seedJob(backend, user, {
      campaign_id: campaign.id,
      status: "failed",
      last_error: "AI gateway error 429",
      payload: { asset_id: brief.id },
    });
    await app.goto(`/campaigns/${campaign.id}`);
    const thumbnail = assetCard(app, "Social Assets").getByAltText("Social Media Captions variation 1");
    await expect(thumbnail).toHaveJSProperty("naturalWidth", 1);
    await expect(
      assetCard(app, "Campaign Brief").getByText("Rate limit exceeded. Please try again in a moment."),
    ).toBeVisible();
  });

  test("is edited and archived", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    const kit = backend.db.insert("brand_kits", { owner_id: user.id, name: "Acme" });
    await app.goto(`/campaigns/${campaign.id}`);
    await app.getByRole("button", { name: "Edit", exact: true }).click();
    const form = app.getByRole("dialog", { name: "Edit Campaign" });
    await form.locator("textarea[name=objective]").fill("Fill the terrace");
    await form.locator("select").selectOption("Acme");
    await form.getByRole("button", { name: "Save" }).click();
    await done(app, "Campaign updated");
    await expect(app.getByText("Fill the terrace")).toBeVisible();
    expect(backend.db.one("campaigns", {})).toMatchObject({ objective: "Fill the terrace", brand_kit_id: kit.id });

    await app.getByRole("button", { name: "Archive" }).click();
    await done(app, "Campaign archived");
    await expect(app.getByRole("button", { name: "Archive" })).toBeHidden();
    expect(backend.db.one("campaigns", {}).status).toBe("archived");
  });

  test("an input is uploaded and deleted", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    await app.goto(`/campaigns/${campaign.id}`);
    await app.getByRole("tab", { name: "Inputs (0)" }).click();
    const panel = app.getByRole("tabpanel");
    await panel.locator("select").selectOption("Brand Guidelines");
    await panel
      .locator("input[type=file]")
      .setInputFiles({ name: "guide.txt", mimeType: "text/plain", buffer: Buffer.from("Be warm") });
    await done(app, "File uploaded");
    await expect(panel.getByText("guide.txt")).toBeVisible();
    const input = backend.db.one("campaign_inputs", {});
    expect(input).toMatchObject({ input_type: "brand_guidelines", mime_type: "text/plain", size_bytes: 7 });
    expect(backend.storage.get("campaign-inputs", input.file_path)?.body.toString()).toBe("Be warm");

    // Once the toast has slid in, it covers the delete button, and a click that waits on it
    // hovers it, which keeps it there. A user waits for it to go.
    await expect(toast(app, "File uploaded")).toBeHidden();
    await panel.getByRole("button").last().click();
    await done(app, "Input deleted");
    expect(backend.db.rows("campaign_inputs")).toEqual([]);
    expect(backend.storage.paths("campaign-inputs")).toEqual([]);
  });

  test("its logs are shown and cleared", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    backend.db.insert("generation_logs", {
      user_id: user.id,
      campaign_id: campaign.id,
      event_type: "asset_generated",
      message: "Campaign Brief is done",
    });
    await app.goto(`/campaigns/${campaign.id}`);
    await app.getByRole("tab", { name: "Logs (1)" }).click();
    await expect(app.getByText("[asset_generated] Campaign Brief is done")).toBeVisible();
    await app.getByRole("button", { name: "Clear All" }).click();
    await done(app, "Logs cleared");
    await expect(app.getByText("No generation logs yet.")).toBeVisible();
    expect(backend.db.rows("generation_logs")).toEqual([]);
  });

  test("a ZIP is built and downloaded", async ({ app, backend, user }) => {
    const { campaign } = seedGenerated(backend, user);
    await app.goto(`/campaigns/${campaign.id}`);
    await app.getByRole("tab", { name: "Export" }).click();
    await app.getByRole("button", { name: "Build ZIP" }).click();
    await done(app, "ZIP build enqueued");
    await expect(app.getByText("Building ZIP...")).toBeVisible();
    expect(backend.db.one("automation_jobs", {})).toMatchObject({
      job_type: "campaign_build_zip",
      payload: { campaign_id: campaign.id, version_number: 1 },
    });
    expect(backend.callsTo("kick-worker")).toEqual([{ campaign_id: campaign.id }]);

    const path = `${user.id}/${campaign.id}/spring.zip`;
    backend.storage.add("campaign-zips", path, { contentType: "application/zip", body: Buffer.from("zipped") });
    const ready = { latest_zip_status: "ready", latest_zip_path: path };
    await expect.poll(() => backend.db.one("campaigns", {}).latest_zip_status).toBe("building");
    backend.db.update("campaigns", { id: campaign.id }, ready);
    const download = app.waitForEvent("download");
    await app.getByRole("button", { name: "Download ZIP" }).click();
    expect((await download).suggestedFilename()).toBe("spring.zip");
  });

  test("one that is not there says so", async ({ app }) => {
    await app.goto(`/campaigns/${crypto.randomUUID()}`);
    await expect(app.getByRole("heading", { name: "Campaign not found" })).toBeVisible();
  });
});

test.describe("asset page", () => {
  const open = (campaign: Row<"campaigns">, asset: Row<"campaign_assets">) =>
    `/campaigns/${campaign.id}/assets/${asset.id}`;

  test("the text is edited into a new version, and the old one restored", async ({ app, backend, user }) => {
    const { campaign, brief } = seedGenerated(backend, user);
    await app.goto(open(campaign, brief));
    await app.getByRole("tab", { name: "Editor" }).click();
    const editor = app.getByRole("tabpanel").getByRole("textbox");
    await expect(editor).toHaveValue("Win the spring.");
    await editor.fill("Win the summer.");
    await expect(app.getByText("Unsaved changes")).toBeVisible();
    await app.getByRole("button", { name: "Save Version" }).click();
    await done(app, "Saved as new version");
    expect(backend.db.one("campaign_assets", { id: brief.id })).toMatchObject({
      text_content: "Win the summer.",
      version_number: 2,
      content: { manually_edited: true },
    });
    expect(backend.db.one("campaign_asset_versions", {})).toMatchObject({
      campaign_asset_id: brief.id,
      version_number: 1,
      text_content: "Win the spring.",
    });

    await app.getByRole("button", { name: "History (1)" }).click();
    await app.getByRole("button", { name: "Restore" }).click();
    await done(app, "Version restored");
    // Until the page is read again the editor may be empty (#50).
    await app.reload();
    await app.getByRole("tab", { name: "Editor" }).click();
    await expect(editor).toHaveValue("Win the spring.");
    expect(backend.db.one("campaign_assets", { id: brief.id })).toMatchObject({
      text_content: "Win the spring.",
      version_number: 3,
    });
  });

  test("is regenerated with instructions", async ({ app, backend, user }) => {
    const { campaign, brief } = seedGenerated(backend, user);
    await app.goto(open(campaign, brief));
    await app.getByRole("button", { name: "Regenerate", exact: true }).click();
    const dialog = app.getByRole("dialog", { name: "Regenerate Content" });
    await dialog.getByRole("textbox").fill("Make it shorter");
    await dialog.getByRole("button", { name: "Regenerate" }).click();
    await done(app, "Regeneration enqueued");
    expect(backend.callsTo("regenerate-campaign-asset")).toEqual([
      { campaign_id: campaign.id, asset_type: "campaign_brief", user_instructions: "Make it shorter" },
    ]);
    expect(backend.db.one("automation_jobs", {}).payload).toMatchObject({ user_instructions: "Make it shorter" });
    await expect(app.getByText("Waiting in queue...")).toBeVisible();
  });

  test("is refined, and the finished text comes in", async ({ app, backend, user }) => {
    const { campaign, brief } = seedGenerated(backend, user);
    await app.goto(open(campaign, brief));
    await expect.poll(() => backend.realtime.isListening("campaign_assets")).toBe(true);
    const composer = app.getByPlaceholder(/^Tell the AI how to change this/);
    await composer.fill("Punchier");
    await composer.press("Enter");
    await done(app, "Regeneration enqueued");
    await expect(app.getByText("Waiting in queue...")).toBeVisible();
    backend.db.update("campaign_assets", { id: brief.id }, { status: "completed", text_content: "Win. Spring." });
    await expect(app.getByText("Win. Spring.")).toBeVisible();
  });

  test("the whole campaign is regenerated only when confirmed", async ({ app, backend, user }) => {
    const { campaign, brief } = seedGenerated(backend, user);
    await app.goto(open(campaign, brief));
    await app.getByRole("button", { name: "Regenerate Full Campaign" }).click();
    await app.getByRole("button", { name: "Cancel" }).click();
    expect(backend.callsTo("enqueue-campaign-generation")).toEqual([]);
    await app.getByRole("button", { name: "Regenerate Full Campaign" }).click();
    await app.getByRole("button", { name: "Yes, Regenerate Everything" }).click();
    await done(app, "Full regeneration enqueued");
    expect(backend.callsTo("enqueue-campaign-generation")).toEqual([{ campaign_id: campaign.id }]);
  });

  test("an image is regenerated", async ({ app, backend, user }) => {
    const { campaign, captions, image } = seedGenerated(backend, user);
    await app.goto(open(campaign, captions));
    await app.getByRole("tab", { name: "Images (1)" }).click();
    await expect(app.getByAltText("Variation 1")).toHaveJSProperty("naturalWidth", 1);
    await app.getByRole("tabpanel").getByRole("button", { name: "Regenerate" }).click();
    const dialog = app.getByRole("dialog", { name: "Regenerate Image" });
    await dialog.getByRole("textbox").fill("More sun");
    await dialog.getByRole("button", { name: "Regenerate" }).click();
    await done(app, "Image regeneration enqueued");
    expect(backend.db.one("automation_jobs", {})).toMatchObject({
      job_type: "campaign_regenerate_image",
      payload: { asset_id: captions.id, variation_index: image.variation_index, user_instructions: "More sun" },
    });
    expect(backend.db.one("campaigns", {}).status).toBe("generating");
    expect(backend.callsTo("kick-worker")).toEqual([{ campaign_id: campaign.id }]);
  });

  test("a library image is put with a post", async ({ app, backend, user }) => {
    const { campaign, captions, image } = seedGenerated(backend, user);
    await app.goto(open(campaign, captions));
    await app.getByRole("button", { name: "Campaign Library (1)" }).click();
    await app.getByRole("button", { name: "Library image 1" }).click();
    await done(app, "Image updated for this post");
    expect(backend.db.one("campaign_assets", { id: captions.id })).toMatchObject({
      version_number: 1,
      content: { image_associations: { "0": image.id } },
    });
  });

  test("one that is not there says so", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    await app.goto(`/campaigns/${campaign.id}/assets/${crypto.randomUUID()}`);
    await expect(app.getByRole("heading", { name: "Asset not found" })).toBeVisible();
  });
});

test.describe("campaign chat", () => {
  async function openChat(page: Page, campaign: Row<"campaigns">) {
    await page.goto(`/campaigns/${campaign.id}`);
    await page.getByRole("tab", { name: "AI Chat" }).click();
  }

  async function send(page: Page, message: string) {
    const composer = page.getByPlaceholder(/^Describe an asset to generate/);
    await composer.fill(message);
    await composer.press("Enter");
  }

  test("a message makes a custom asset, which opens and is deleted", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    await openChat(app, campaign);
    await send(app, "Write a FAQ");
    await done(app, "Saved Custom Asset: FAQ");
    expect(backend.callsTo("custom-chat")).toEqual([
      { conversation_id: null, message: "Write a FAQ", campaign_id: campaign.id },
    ]);
    const asset = backend.db.one("custom_assets", {});
    expect(asset).toMatchObject({ title: "Welcome FAQ", source: "chat_auto", images_status: "none" });
    await app.getByRole("link", { name: "View" }).click();
    await expect(app).toHaveURL(new RegExp(`/custom-assets/${asset.id}$`));
    await expect(app.getByText("We open at nine.")).toBeVisible();

    await app.getByRole("link", { name: "Back to Campaign" }).click();
    await expect(app.getByRole("heading", { name: "Custom Assets (from AI Chat)" })).toBeVisible();
    await choose(app, "Delete");
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await done(app, "Custom asset deleted");
    expect(backend.db.rows("custom_assets")).toEqual([]);
  });

  test("the next message of a new chat starts another chat", async ({ app, backend, user }) => {
    // The app never learns which conversation it started: custom-chat does not expose the header that says it.
    const campaign = seedCampaign(backend, user);
    await openChat(app, campaign);
    await send(app, "Write a FAQ");
    await expect(app.getByText("Saved as Custom Asset ·")).toHaveCount(1);
    await send(app, "Write another");
    await expect(app.getByText("Saved as Custom Asset ·")).toHaveCount(2);
    expect(backend.callsTo("custom-chat").map(({ conversation_id }) => conversation_id)).toEqual([null, null]);
    expect(backend.db.rows("chat_conversations").map(({ title }) => title)).toEqual(["Write a FAQ", "Write another"]);
  });

  test("an answer the AI could not give is told", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    backend.answers.customAsset = null;
    await openChat(app, campaign);
    await send(app, "Write a FAQ");
    await expect(app.getByText("I couldn't produce that asset cleanly. Please rephrase.")).toBeVisible();
    expect(backend.db.rows("custom_assets")).toEqual([]);
  });

  test("an old chat is read, continued, and its answer saved", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    const conversation = backend.db.insert("chat_conversations", {
      user_id: user.id,
      campaign_id: campaign.id,
      title: "Opening words",
    });
    const conversation_id = conversation.id;
    backend.db.insert("chat_messages", { conversation_id, role: "user", content: "How do we greet?" });
    const reply = backend.db.insert("chat_messages", { conversation_id, role: "assistant", content: "With a smile." });
    await openChat(app, campaign);
    await app.getByRole("button", { name: /^Opening words/ }).click();
    await expect(app.getByText("How do we greet?")).toBeVisible();
    await expect(app.getByText("With a smile.")).toBeVisible();

    await app.getByRole("button", { name: "Save as Asset" }).click();
    const dialog = app.getByRole("dialog", { name: "Save as Custom Asset" });
    await dialog.getByRole("textbox").fill("Greeting");
    await dialog.getByRole("button", { name: "Save Asset" }).click();
    await done(app, "Asset saved!");
    expect(backend.db.one("custom_assets", {})).toMatchObject({
      title: "Greeting",
      content: "With a smile.",
      source: "chat_manual",
      chat_message_id: reply.id,
      conversation_id,
    });

    await send(app, "And goodbye?");
    await expect(app.getByText("Saved as Custom Asset ·")).toHaveCount(2);
    expect(backend.callsTo("custom-chat")).toEqual([
      { conversation_id, message: "And goodbye?", campaign_id: campaign.id },
    ]);
    expect(backend.db.one("chat_conversations", {}).context_config).toEqual({
      avatar_id: campaign.avatar_id,
      product_id: campaign.product_id,
    });
  });

  test("failed images of a custom asset are made again", async ({ app, backend, user }) => {
    const campaign = seedCampaign(backend, user);
    const asset = backend.db.insert("custom_assets", {
      user_id: user.id,
      campaign_id: campaign.id,
      title: "Poster",
      content: "",
      images_status: "failed",
      structured_content: {
        items: [{ index: 1, kind: "image", image: { prompt: "A poster", status: "failed" } }],
      },
    });
    await app.goto(`/campaigns/${campaign.id}/custom-assets/${asset.id}`);
    await expect(app.getByText("Image generation failed", { exact: true })).toBeVisible();
    await app.getByRole("button", { name: "Re-run image generation" }).click();
    await done(app, "Image generation re-started");
    expect(backend.callsTo("generate-custom-asset-images")).toEqual([{ custom_asset_id: asset.id }]);
    await expect(app.getByRole("button", { name: "Re-run image generation" })).toBeHidden();
  });
});
