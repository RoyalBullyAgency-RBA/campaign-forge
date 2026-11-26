import type { Page } from "@playwright/test";
import type { FakeBackend } from "./fake/backend";
import type { Insert } from "./fake/schema";
import { seedAsset, seedCampaign, seedMeta, seedTeam, asAccount, type SeedUser } from "./seed";
import { expect, failedRequest, test, toast } from "./test";

const done = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

function seedCaptions(backend: FakeBackend, user: SeedUser) {
  const campaign = seedCampaign(backend, user, { status: "completed", channel_mix: ["social_captions"] });
  const asset = seedAsset(backend, campaign, {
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
  const file_path = `${user.id}/caption.png`;
  backend.storage.add("campaign-assets", file_path);
  const image = backend.db.insert("campaign_asset_images", {
    campaign_id: campaign.id,
    campaign_asset_id: asset.id,
    status: "completed",
    file_path,
  });
  return { campaign, asset, image, path: `/campaigns/${campaign.id}/assets/${asset.id}` };
}

function seedPost(
  backend: FakeBackend,
  user: SeedUser,
  given: Partial<Insert<"social_posts">> = {},
  target = "scheduled",
) {
  const { account } = seedMeta(backend, user);
  const campaign = seedCampaign(backend, user);
  const post = backend.db.insert("social_posts", {
    user_id: user.id,
    created_by: user.id,
    campaign_id: campaign.id,
    caption_snapshot: "Spring is here",
    media_bucket: "campaign-assets",
    media_path: "caption.png",
    scheduled_at: "2099-05-01T13:30:00Z",
    scheduled_timezone: "Europe/Amsterdam",
    status: "scheduled",
    ...given,
  });
  const { id } = backend.db.insert("social_post_targets", {
    social_post_id: post.id,
    meta_account_id: account.id,
    platform: "facebook_page",
    idempotency_key: crypto.randomUUID(),
    status: target,
    ...(target === "failed" ? { last_error: "Expired access_token=EAAsecret", attempt_count: 5 } : {}),
  });
  return { post, targetId: id };
}

test.describe("scheduling", () => {
  test("a post is scheduled for later", async ({ app, backend, user }) => {
    const { account } = seedMeta(backend, user);
    const { campaign, asset, image, path } = seedCaptions(backend, user);
    await app.goto(path);
    await app.getByRole("button", { name: "Publish / Schedule" }).click();
    const dialog = app.getByRole("dialog");
    const next = dialog.getByRole("button", { name: "Continue" });
    await expect(dialog.getByLabel("Caption")).toHaveValue("Spring is here\n\nBook now\n\n#spring");
    await dialog.getByLabel("Caption").fill("Come outside");
    await next.click();
    await expect(next).toBeDisabled();
    await dialog.getByRole("checkbox").click();
    await next.click();
    await dialog.getByLabel("Schedule for later").click();
    await dialog.getByLabel(/^Date & time/).fill("2020-01-01T10:00");
    await expect(dialog.getByText("Schedule at least 2 minutes in the future.")).toBeVisible();
    await expect(next).toBeDisabled();
    await dialog.getByLabel(/^Date & time/).fill("2099-07-01T10:00");
    await next.click();
    await expect(dialog.getByText("7/1/2099, 10:00:00 AM (America/New_York)")).toBeVisible();
    // The bell also shows the "Post scheduled" notification the function inserts, so there are two toasts: #54.
    await expect.poll(() => backend.realtime.isListening("notifications")).toBe(true);
    await dialog.getByRole("button", { name: "Confirm & schedule" }).click();
    const scheduled = app
      .locator("[data-sonner-toast]")
      .filter({ has: app.getByText("Post scheduled", { exact: true }) });
    await expect(scheduled).toHaveCount(2);
    await expect(
      scheduled.filter({ hasText: "Your post is scheduled for 7/1/2099, 10:00:00 AM (America/New_York)." }),
    ).toHaveCount(1);

    expect(backend.callsTo("social-schedule-post")).toEqual([
      {
        campaign_id: campaign.id,
        campaign_asset_id: asset.id,
        campaign_asset_image_id: image.id,
        team_id: null,
        title: "Spring",
        caption_snapshot: "Come outside",
        ai_generated: true,
        scheduled_at: "2099-07-01T14:00:00.000Z",
        scheduled_timezone: "America/New_York",
        destinations: [{ meta_account_id: account.id, caption_override: null }],
      },
    ]);
    await expect(app).toHaveURL(/[/]publishing$/);
    await expect(app.getByRole("button", { name: /Jul 1, 2099, 10:00 AM.*Come outside.*Acme Page/ })).toBeVisible();
  });

  test("without a connected account there is nowhere to post", async ({ app, backend, user }) => {
    const { path } = seedCaptions(backend, user);
    await app.goto(path);
    await app.getByRole("button", { name: "Publish / Schedule" }).click();
    await app.getByRole("button", { name: "Continue" }).click();
    await expect(app.getByText("No Meta connection for this workspace.")).toBeVisible();
    await expect(app.getByRole("button", { name: "Continue" })).toBeDisabled();
    await app.getByRole("link", { name: "Connect Meta" }).click();
    await expect(app).toHaveURL(/[/]settings$/);
  });

  /** Opens the dialog and goes as far as confirming, publishing now to the one account. */
  async function toConfirm(page: Page, path: string) {
    await page.goto(path);
    await page.getByRole("button", { name: "Publish / Schedule" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Continue" }).click();
    await dialog.getByRole("checkbox").click();
    await dialog.getByRole("button", { name: "Continue" }).click();
    await dialog.getByRole("button", { name: "Continue" }).click();
    return dialog;
  }

  test("a post is published now, at the time it is confirmed", async ({ app, backend, user }) => {
    const now = "2026-03-02T09:30:00.000Z";
    await app.clock.setFixedTime(now);
    const { account } = seedMeta(backend, user);
    const { image, path } = seedCaptions(backend, user);
    const dialog = await toConfirm(app, path);
    await dialog.getByRole("button", { name: "Confirm & publish now" }).click();
    await done(app, "Publish request queued");

    expect(backend.callsTo("social-schedule-post")).toMatchObject([
      { scheduled_at: now, destinations: [{ meta_account_id: account.id }] },
    ]);
    const [post] = backend.db.rows("social_posts");
    expect(post).toMatchObject({ campaign_asset_image_id: image.id, status: "scheduled" });
    expect(Date.parse(post?.scheduled_at ?? "")).toBe(Date.parse(now));
    expect(backend.db.rows("social_post_targets")).toMatchObject([
      { social_post_id: post?.id, meta_account_id: account.id, status: "scheduled" },
    ]);
    expect(Date.parse(backend.db.rows("social_post_targets")[0]?.next_attempt_at ?? "")).toBe(Date.parse(now));
  });

  test("a connection that must be reconnected is refused, and nothing is posted", async ({
    app,
    backend,
    consoleErrors,
    user,
  }) => {
    consoleErrors.push(failedRequest(400, "Bad Request"));
    seedMeta(backend, user, { status: "reconnect_required" });
    const { path } = seedCaptions(backend, user);
    const dialog = await toConfirm(app, path);
    await dialog.getByRole("button", { name: "Confirm & publish now" }).click();
    await done(app, "Edge Function returned a non-2xx status code");
    await expect(dialog).toBeVisible();
    expect(backend.db.rows("social_posts")).toEqual([]);
    expect(backend.db.rows("social_post_targets")).toEqual([]);
  });

  test("an account that is gone is refused, and nothing is posted", async ({
    app,
    backend,
    consoleErrors,
    user,
  }) => {
    consoleErrors.push(failedRequest(403, "Forbidden"));
    const { account } = seedMeta(backend, user);
    const { path } = seedCaptions(backend, user);
    const dialog = await toConfirm(app, path);
    backend.db.delete("meta_accounts", { id: account.id });
    await dialog.getByRole("button", { name: "Confirm & publish now" }).click();
    await done(app, "Edge Function returned a non-2xx status code");
    await expect(dialog).toBeVisible();
    expect(backend.db.rows("social_posts")).toEqual([]);
    expect(backend.db.rows("social_post_targets")).toEqual([]);
  });
});

test.describe("schedule", () => {
  test("a post is rescheduled in its own timezone", async ({ app, backend, user }) => {
    const { post, targetId } = seedPost(backend, user);
    await app.goto("/publishing");
    await app.getByRole("button", { name: /May 1, 2099, 3:30 PM/ }).click();
    await app.getByRole("button", { name: "Reschedule" }).click();
    const dialog = app.getByRole("dialog", { name: "Reschedule post" });
    const when = dialog.locator("input[type=datetime-local]");
    await expect(when).toHaveValue("2099-05-01T15:30");
    await when.fill("2020-01-01T09:00");
    await dialog.getByRole("button", { name: "Save new time" }).click();
    await done(app, "Must be at least a minute in the future");
    await when.fill("2099-05-02T09:00");
    await dialog.getByRole("button", { name: "Save new time" }).click();
    await done(app, "Post rescheduled");
    await expect(app.getByRole("button", { name: /May 2, 2099, 9:00 AM/ })).toBeVisible();
    expect(Date.parse(backend.db.one("social_posts", { id: post.id }).scheduled_at)).toBe(
      Date.parse("2099-05-02T07:00:00Z"),
    );
    expect(Date.parse(backend.db.one("social_post_targets", { id: targetId }).next_attempt_at)).toBe(
      Date.parse("2099-05-02T07:00:00Z"),
    );
  });

  test("a post is cancelled", async ({ app, backend, user }) => {
    const { post, targetId } = seedPost(backend, user);
    await app.goto("/publishing");
    await app.getByRole("button", { name: /Spring is here/ }).click();
    await app.getByRole("button", { name: "Cancel post" }).click();
    await app.getByRole("button", { name: "Yes, cancel" }).click();
    await done(app, "Post cancelled");
    await expect(app.getByText("No posts in this view.")).toBeVisible();
    await app.getByRole("tab", { name: "Cancelled" }).click();
    await expect(app.getByRole("button", { name: /Spring is here/ })).toBeVisible();
    expect(backend.db.one("social_posts", { id: post.id }).status).toBe("cancelled");
    expect(backend.db.one("social_post_targets", { id: targetId }).status).toBe("cancelled");
  });

  test("a failed destination is tried again, and its token is not shown", async ({ app, backend, user }) => {
    const { post, targetId } = seedPost(backend, user, {}, "failed");
    expect(backend.db.one("social_posts", { id: post.id }).status).toBe("failed");
    await app.goto("/publishing");
    await app.getByRole("tab", { name: "Failed" }).click();
    await app.getByRole("button", { name: /Spring is here/ }).click();
    await expect(app.getByText("Expired access_token=***")).toBeVisible();
    await expect(app.getByText("Attempts 5/5")).toBeVisible();
    await app.getByRole("button", { name: "Retry" }).click();
    await done(app, "Retry queued");
    expect(backend.db.one("social_posts", { id: post.id }).status).toBe("scheduled");
    expect(backend.db.one("social_post_targets", { id: targetId })).toMatchObject({
      status: "scheduled",
      attempt_count: 0,
      last_error: null,
    });
  });

  test("posts are searched by caption or campaign", async ({ app, backend, user }) => {
    seedPost(backend, user);
    await app.goto("/publishing");
    const post = app.getByRole("button", { name: /Spring is here/ });
    await app.getByPlaceholder("Search caption or campaign").fill("launch");
    await expect(post).toBeVisible();
    await app.getByPlaceholder("Search caption or campaign").fill("autumn");
    await expect(post).toBeHidden();
  });

  test("a team member sees the team's posts and cannot change them", async ({ app, backend, user }) => {
    const grace = asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });
    const team = seedTeam(backend, grace, [user]);
    seedPost(backend, grace, { team_id: team.id });
    seedPost(backend, user, { caption_snapshot: "My own post" });
    await app.goto("/publishing");
    await expect(app.getByText("My own post")).toBeHidden();
    await app.getByRole("button", { name: /Spring is here/ }).click();
    await expect(app.getByRole("dialog").getByText("Acme Page")).toBeVisible();
    await expect(app.getByRole("button", { name: "Cancel post" })).toBeHidden();
    await expect(app.getByRole("button", { name: "Reschedule" })).toBeHidden();
  });
});
