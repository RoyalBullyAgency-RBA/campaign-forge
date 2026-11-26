// The AI chat panel, and the standalone assets saved from it.
import type { Page } from "@playwright/test";
import type { FakeBackend } from "./fake/backend";
import type { Insert, Row } from "./fake/schema";
import { seedAvatar, type SeedUser } from "./seed";
import { expect, failedRequest, test, toast } from "./test";

const done = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

const adCopy = {
  assetType: "ad_copy",
  content: { title: "Terrace ad", headline: "Sun on your plate" },
  text: "Sun on your plate",
  imagePrompts: [],
};

test.describe("AI chat panel", () => {
  const panel = (page: Page) => page.getByRole("dialog", { name: "AI Chat" });

  async function openPanel(page: Page) {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Open AI Chat" }).click();
    await expect(panel(page)).toBeVisible();
  }

  async function send(page: Page, message: string) {
    await panel(page).getByLabel("Message", { exact: true }).fill(message);
    await panel(page).getByRole("button", { name: "Send message" }).click();
  }

  test("a message is answered, and the next continues the chat", async ({ app, backend, user }) => {
    const avatar = seedAvatar(backend, user);
    await openPanel(app);
    await panel(app).getByLabel("Avatar context").click();
    await app.getByRole("option", { name: "Busy Bella" }).click();
    await send(app, "Hi there");
    await expect(panel(app).getByText("Hello from the assistant")).toBeVisible();
    await expect(panel(app).getByText("Hi there")).toBeVisible();
    const conversation = backend.db.one("ai_chat_conversations", {});
    expect(conversation).toMatchObject({ user_id: user.id, title: "Hi there", selected_avatar_id: avatar.id });

    backend.answers.chat = { text: "Still here" };
    await send(app, "And now?");
    await expect(panel(app).getByText("Still here")).toBeVisible();
    expect(backend.callsTo("ai-chat")).toMatchObject([
      { conversation_id: null, message: "Hi there", response_mode: "auto", avatar_id: avatar.id, title: "Hi there" },
      { conversation_id: conversation.id, message: "And now?", response_mode: "auto" },
    ]);
  });

  test("an asset is made, saved and opened", async ({ app, backend, user }) => {
    backend.answers.chat = adCopy;
    await openPanel(app);
    await panel(app).getByLabel("Response mode").click();
    await app.getByRole("option", { name: "Create asset" }).click();
    await expect(panel(app).getByLabel("Asset type")).toHaveText("Ad Copy");
    await send(app, "An ad for the terrace");
    await panel(app).getByRole("button", { name: "Save as Asset" }).click();
    expect(backend.callsTo("ai-chat")).toMatchObject([{ response_mode: "asset", requested_asset_type: "ad_copy" }]);

    const dialog = app.getByRole("dialog", { name: "Save as Asset" });
    await expect(dialog.getByLabel("Title")).toHaveValue("Terrace ad");
    await dialog.getByLabel("Title").fill("My terrace ad");
    await dialog.getByRole("button", { name: "Save as Asset" }).click();
    await done(app, "Saved as a Standalone Asset");
    const asset = backend.db.one("standalone_assets", {});
    expect(asset).toMatchObject({
      user_id: user.id,
      title: "My terrace ad",
      asset_type: "ad_copy",
      content: adCopy.content,
      text_content: "Sun on your plate",
      version_number: 1,
    });
    await panel(app).getByRole("link", { name: "View Asset" }).click();
    await expect(app).toHaveURL(new RegExp(`/assets/${asset.id}$`));
  });

  test("a failed image is made again", async ({ app, backend }) => {
    backend.answers.chat = { ...adCopy, imagePrompts: ["A sunny terrace"] };
    await openPanel(app);
    await send(app, "An ad with a picture");
    await expect(panel(app).getByText("#1 · Queued")).toBeVisible();
    backend.db.update("ai_chat_message_images", {}, { status: "failed" });
    await panel(app).getByRole("button", { name: "Retry 1 failed image" }).click({ timeout: 15_000 });
    await done(app, "Retrying image generation");
    await expect(panel(app).getByAltText("A sunny terrace")).toHaveJSProperty("naturalWidth", 1);
  });

  test("a refusal is told", async ({ app, backend, consoleErrors }) => {
    consoleErrors.push(failedRequest(402, "Payment Required"));
    backend.fail("ai-chat", 402, "no credits");
    await openPanel(app);
    await send(app, "Hi there");
    await expect(panel(app).getByText("AI credits are exhausted. Add credits to continue.")).toBeVisible();
  });

  const file = { name: "menu.txt", mimeType: "text/plain", buffer: Buffer.from("Soup") };

  test("a file attached before the first message is lost", async ({ app, backend }) => {
    // The input is emptied, and its list of files with it, while the chat is being made.
    await openPanel(app);
    await panel(app).locator("input[type=file]").setInputFiles(file);
    await done(app, "Reference file uploaded");
    expect(backend.db.rows("ai_chat_conversations").map(({ title }) => title)).toEqual(["New chat"]);
    expect(backend.db.rows("ai_chat_attachments")).toEqual([]);
    expect(backend.storage.paths("ai-chat-files")).toEqual([]);
  });

  test("a file is attached and goes with the message", async ({ app, backend, user }) => {
    backend.db.insert("ai_chat_conversations", { user_id: user.id, title: "Menu" });
    await openPanel(app);
    await panel(app).getByRole("button", { name: "Conversations" }).click();
    await panel(app).getByRole("button", { name: "Menu", exact: true }).click();
    await panel(app).locator("input[type=file]").setInputFiles(file);
    await done(app, "Reference file uploaded");
    await expect(panel(app).getByText("menu.txt")).toBeVisible();
    await send(app, "What is on the menu?");
    await expect(panel(app).getByText("Hello from the assistant")).toBeVisible();
    const attachment = backend.db.one("ai_chat_attachments", {});
    expect(attachment).toMatchObject({ extraction_status: "complete", extracted_text: "Soup" });
    expect(backend.callsTo("ai-chat")).toMatchObject([{ attachment_ids: [attachment.id] }]);
  });

  test("a chat is renamed and deleted with its files", async ({ app, backend, user }) => {
    const { id } = backend.db.insert("ai_chat_conversations", { user_id: user.id, title: "Menu" });
    backend.storage.add("ai-chat-files", `${user.id}/menu.txt`);
    backend.db.insert("ai_chat_attachments", {
      conversation_id: id,
      uploaded_by: user.id,
      file_name: "menu.txt",
      file_path: `${user.id}/menu.txt`,
    });
    await openPanel(app);
    await panel(app).getByRole("button", { name: "Conversations" }).click();
    await panel(app).getByRole("button", { name: "Rename Menu" }).click();
    await panel(app).getByRole("listitem").getByRole("textbox").fill("Dinner");
    await panel(app).getByRole("button", { name: "Save title" }).click();
    await panel(app).getByRole("button", { name: "Delete Dinner" }).click();
    expect(backend.db.one("ai_chat_conversations", { id }).title).toBe("Dinner");
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await done(app, "Conversation deleted");
    await expect(panel(app).getByText("No conversations yet.")).toBeVisible();
    expect(backend.db.rows("ai_chat_conversations")).toEqual([]);
    expect(backend.storage.paths("ai-chat-files")).toEqual([]);
  });
});

test.describe("standalone assets", () => {
  function seedStandalone(
    { db }: FakeBackend,
    user: SeedUser,
    given: Partial<Insert<"standalone_assets">> = {},
  ): Row<"standalone_assets"> {
    return db.insert("standalone_assets", {
      user_id: user.id,
      asset_type: "ad_copy",
      title: "Terrace ad",
      content: { headline: "Sun on your plate" },
      text_content: "Sun on your plate",
      ...given,
    });
  }

  test("they are searched and filtered by type", async ({ app, backend, user }) => {
    seedStandalone(backend, user);
    seedStandalone(backend, user, { title: "Winter post", asset_type: "blog_post", text_content: "Soup season" });
    await app.goto("/assets");
    const titles = app.getByRole("main").getByRole("link").getByRole("heading");
    await expect(titles).toHaveText(["Winter post", "Terrace ad"]);
    await app.getByLabel("Search assets").fill("plate");
    await expect(titles).toHaveText(["Terrace ad"]);
    await app.getByLabel("Search assets").fill("");
    await app.getByLabel("Filter by asset type").click();
    await app.getByRole("option", { name: "Blog Post" }).click();
    await expect(titles).toHaveText(["Winter post"]);
    await app.getByLabel("Search assets").fill("plate");
    await expect(app.getByText("No assets match your search. Try a different term or filter.")).toBeVisible();
  });

  test("they are paged", async ({ app, backend, user }) => {
    for (let index = 1; index <= 25; index += 1) seedStandalone(backend, user, { title: `Ad ${String(index)}` });
    await app.goto("/assets");
    await expect(app.getByText("Page 1 of 2 · 25 assets")).toBeVisible();
    await app.getByRole("button", { name: "Next" }).click();
    await expect(app.getByRole("main").getByRole("link").getByRole("heading")).toHaveText(["Ad 1"]);
  });

  test("one is renamed", async ({ app, backend, user }) => {
    const asset = seedStandalone(backend, user);
    await app.goto(`/assets/${asset.id}`);
    await app.getByRole("button", { name: "Rename asset" }).click();
    await app.getByLabel("Asset title").fill("Garden ad");
    await app.getByRole("button", { name: "Save", exact: true }).click();
    await done(app, "Title updated");
    await expect(app.getByRole("heading", { name: "Garden ad" })).toBeVisible();
    expect(backend.db.one("standalone_assets", {})).toMatchObject({ title: "Garden ad", version_number: 1 });
  });

  test("the content is edited into a new version, and the old one restored", async ({ app, backend, user }) => {
    const asset = seedStandalone(backend, user);
    await app.goto(`/assets/${asset.id}`);
    await app.getByRole("tab", { name: "Content" }).click();
    await app.getByRole("button", { name: "Edit" }).click();
    await app.getByLabel("Asset content").fill('["not an object"]');
    await app.getByRole("button", { name: "Save as new version" }).click();
    await done(app, "Content must be a JSON object");
    await app.getByLabel("Asset content").fill('{ "headline": "Moon on your plate" }');
    await app.getByRole("button", { name: "Save as new version" }).click();
    await done(app, "Saved as a new version");
    await expect(app.getByText("Version 2")).toBeVisible();
    expect(backend.db.one("standalone_assets", {}).content).toEqual({ headline: "Moon on your plate" });

    await app.getByRole("tab", { name: "History (2)" }).click();
    await app.getByRole("button", { name: "Restore" }).click();
    await done(app, "Restored version 1");
    await expect(app.getByRole("tab", { name: "History (3)" })).toBeVisible();
    expect(backend.db.one("standalone_assets", {})).toMatchObject({
      version_number: 3,
      content: { headline: "Sun on your plate", restored_from: 1 },
    });
  });

  test("one is regenerated with instructions", async ({ app, backend, user }) => {
    const asset = seedStandalone(backend, user);
    await app.goto(`/assets/${asset.id}`);
    await app.getByRole("button", { name: "Regenerate" }).click();
    const dialog = app.getByRole("dialog", { name: "Regenerate this asset" });
    await dialog.getByLabel("Regeneration instructions").fill("Shorter");
    await dialog.getByRole("button", { name: "Regenerate" }).click();
    await done(app, "Version 2 created");
    expect(backend.callsTo("regenerate-standalone-asset")).toEqual([
      { asset_id: asset.id, user_instructions: "Shorter" },
    ]);
    await expect(app.getByText("Version 2", { exact: true })).toBeVisible();
    await app.getByRole("tab", { name: "Content" }).click();
    await expect(app.getByText('"headline": "A new headline"')).toBeVisible();
  });

  test("a regeneration that fails leaves it as it was", async ({ app, backend, consoleErrors, user }) => {
    consoleErrors.push(failedRequest(502, "Bad Gateway"));
    const asset = seedStandalone(backend, user);
    backend.fail("regenerate-standalone-asset", 502, "The AI could not produce a valid version.");
    await app.goto(`/assets/${asset.id}`);
    await app.getByRole("button", { name: "Regenerate" }).click();
    await app.getByRole("dialog").getByRole("button", { name: "Regenerate" }).click();
    await done(app, "Edge Function returned a non-2xx status code");
    expect(backend.db.one("standalone_assets", {}).version_number).toBe(1);
  });

  test("a failed image is made again", async ({ app, backend, user }) => {
    const asset = seedStandalone(backend, user);
    backend.db.insert("standalone_asset_images", {
      standalone_asset_id: asset.id,
      variation_index: 0,
      prompt: "A sunny terrace",
      status: "failed",
      error_message: "No sun",
    });
    await app.goto(`/assets/${asset.id}`);
    await expect(app.getByText("No sun")).toBeVisible();
    await app.getByRole("button", { name: "Retry image 1" }).click();
    await done(app, "Image generation restarted");
    await expect(app.getByAltText("A sunny terrace")).toHaveJSProperty("naturalWidth", 1);
    expect(backend.callsTo("generate-standalone-asset-images")).toEqual([
      { standalone_asset_id: asset.id, only_index: 0 },
    ]);
  });

  test("one is deleted with its versions and images", async ({ app, backend, user }) => {
    const asset = seedStandalone(backend, user);
    const file_path = `${user.id}/standalone-assets/v0.png`;
    backend.storage.add("ai-chat-files", file_path);
    const standalone_asset_id = asset.id;
    backend.db.insert("standalone_asset_images", {
      standalone_asset_id,
      variation_index: 0,
      status: "completed",
      file_path,
    });
    await app.goto(`/assets/${asset.id}`);
    await app.getByRole("button", { name: "Delete" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await done(app, "Asset deleted");
    await expect(app).toHaveURL(/[/]assets$/);
    await expect(app.getByText("No assets yet")).toBeVisible();
    expect(backend.db.rows("standalone_assets")).toEqual([]);
    expect(backend.db.rows("standalone_asset_images")).toEqual([]);
    expect(backend.storage.paths("ai-chat-files")).toEqual([]);
  });

  test("one that is not there says so", async ({ app }) => {
    await app.goto(`/assets/${crypto.randomUUID()}`);
    await expect(app.getByText("Asset not found")).toBeVisible();
  });
});
