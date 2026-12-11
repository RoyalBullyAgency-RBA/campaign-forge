// A reel's Cover step: the picture (a photo, an upload or generated), the hook on top, how each app shows the cover,
// its History, and what changing the picture does to the clips made from it.
import { expect, images, pickFiles, test } from "./helpers";
import { dragBy, openReel, seeThroughHook, steps, toStep } from "./reels-cover.helpers";
import type { Page } from "@playwright/test";

// The dev server counts as up once it serves the page's HTML, but it builds the app's code on the first page load,
// which with other journey runs going on the same machine can take longer than a journey's 30 s. Load the app once in
// a page of its own first. It takes no screenshots, and each journey still starts from its own page load and the seed.
test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await page.goto(new URL("/v2/clients/riverside-roofing/reels/reel-cricket", info.project.use.baseURL).href, { timeout: 110_000 });
  await expect(page.getByRole("heading", { level: 2, name: "2. Cover" })).toBeVisible({ timeout: 110_000 });
  await page.close();
});

/** The parts of the Cover step a person looks at. */
function cover(page: Page) {
  const picture = page.getByRole("region", { name: "Picture" });
  const hook = page.getByRole("region", { name: "Hook" });
  return {
    heading: page.getByRole("heading", { level: 2, name: "2. Cover" }),
    picture,
    hook,
    // The Picture column's History sits right above it, so bringing it up the screen shows History clear of the footer.
    hookHeading: hook.getByRole("heading", { name: "Hook" }),
    photos: picture.getByRole("radiogroup", { name: "Image to use as the picture" }),
    history: picture.getByRole("radiogroup", { name: "Pictures this reel generated or saved" }),
    // The picture in the 9:16 frame, which is dragged to move it and scrolled to zoom it.
    frame: page.getByRole("img", { name: /in the cover\. Drag to move it, scroll to zoom\./ }),
    zoom: page.getByRole("slider", { name: "Zoom" }),
    // The hook layer on the frame: dragged to move it, its corner to resize it.
    layer: page.getByRole("slider", { name: /^The hook\. Drag it to move it/ }),
    size: hook.getByRole("slider", { name: "Size" }),
    onOff: hook.getByRole("switch", { name: "Hook on the cover" }),
    shown: page.getByRole("radiogroup", { name: "How it's shown" }),
    where: page.getByRole("radiogroup", { name: "Where in the app" }),
    looksGood: page.getByRole("button", { name: /Looks good/ }),
    save: page.getByRole("button", { name: "Save", exact: true }),
    unsaved: page.getByText("Unsaved changes", { exact: true }),
  };
}

test("A teammate picks a Profile photo as the cover picture and moves and zooms it in the frame", async ({ page, shot }) => {
  await openReel(page, "reel-cricket");
  const c = cover(page);
  await expect(c.heading).toBeVisible();
  await expect(c.frame).toHaveAccessibleName(/^cricket-front\.jpg in the cover/);
  await expect(c.photos.getByTitle("cricket-front.jpg (Roof cricket)")).toHaveAttribute("aria-checked", "true");
  await shot("cover-step");

  await c.photos.getByTitle("dale-front.jpg (Dale Whitaker)").click();
  await expect(c.photos.getByTitle("dale-front.jpg (Dale Whitaker)")).toHaveAttribute("aria-checked", "true");
  await expect(c.frame).toHaveAccessibleName(/^dale-front\.jpg in the cover/);
  // A newly picked photo starts centred and filling the frame.
  await expect(c.zoom).toHaveValue("1");
  await shot("profile-photo-picked");

  // Scrolling over the picture zooms it.
  await c.frame.hover();
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await expect(c.zoom).toHaveValue("1.3");
  await shot("zoomed-in");

  // Dragging the picture moves it inside the frame.
  const picture = c.frame.locator("img").first();
  await expect(picture).toHaveAttribute("style", /object-position: 50% 50%/);
  await dragBy(page, c.frame, 70, 0);
  await expect(picture).not.toHaveAttribute("style", /object-position: 50% 50%/);
  await expect(c.zoom).toHaveValue("1.3");
  await shot("moved-in-frame");

  await c.looksGood.click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "The cover, no video yet" })).toBeVisible();
  await shot("cover-accepted");
});

test("A teammate uploads an image and uses it as the cover picture", async ({ page, shot }) => {
  await openReel(page, "reel-cricket");
  const c = cover(page);
  await expect(c.frame).toHaveAccessibleName(/^cricket-front\.jpg in the cover/);
  await shot("cover-step");

  await pickFiles(page, c.picture.locator("label").filter({ hasText: "Upload" }), images("porch-at-dusk.png"));
  const uploaded = c.photos.getByTitle("porch-at-dusk.png (Uploaded for this reel)");
  await expect(uploaded).toHaveAttribute("aria-checked", "true");
  await expect(c.frame).toHaveAccessibleName(/^porch-at-dusk\.png in the cover/);
  await uploaded.scrollIntoViewIfNeeded();
  await shot("upload-in-use");

  // The upload is one of this reel's photos from now on, under its own owner in Whose photos.
  await c.picture.getByRole("combobox", { name: "Whose photos" }).click();
  await page.getByRole("option", { name: "Uploaded for this reel (2)" }).click();
  await expect(c.photos.getByRole("radio")).toHaveCount(2);
  await shot("this-reels-uploads");

  await c.looksGood.click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "The cover, no video yet" })).toBeVisible();
  await shot("cover-accepted");
});

test("A teammate generates the cover picture from a prompt that mentions a person", async ({ page, shot }) => {
  // A new reel, so the picture has never been made before.
  await page.goto("/v2/clients/riverside-roofing/reels");
  await page.getByRole("button", { name: "New reel" }).click();
  await page.getByRole("textbox", { name: "Title" }).fill("Gutter guards before winter");
  await page.getByRole("textbox", { name: "Hook" }).fill("Are your gutters ready for ice?");
  await page.getByRole("textbox", { name: "Post caption" }).fill("Gutter guards keep ice dams off your roof. Free check from Riverside Roofing.");
  await page.getByRole("button", { name: /Looks good/ }).click();
  const c = cover(page);
  await expect(c.heading).toBeVisible();

  await c.picture.getByRole("radiogroup", { name: "Where the picture comes from" }).getByRole("radio", { name: "Generate it" }).click();
  await expect(page.getByText("No picture yet. It shows here, 9:16, once it's made.")).toBeVisible();
  await expect(c.picture.getByText("0 of 6 sent")).toBeVisible();
  await shot("generate-chosen");

  const prompt = c.picture.getByRole("textbox", { name: "Picture prompt" });
  await prompt.click();
  await page.keyboard.type("@Da");
  const people = page.getByRole("listbox", { name: "People and objects" });
  await expect(people.getByRole("option")).toHaveText([/Dale Whitaker\s*Person · 4 photos/]);
  await shot("mention-list");

  await page.keyboard.press("Enter");
  await page.keyboard.type("stands on a ladder at the gutter of a two-story house, smiling at the camera, late afternoon light.");
  await expect(people).toBeHidden();
  await expect(prompt.locator("[data-mention]")).toHaveText("Dale Whitaker");
  // Mentioning Dale sends his Profile photos, so the model knows what he looks like.
  await expect(c.picture.getByText("4 of 6 sent")).toBeVisible();
  await expect(c.picture.getByRole("checkbox", { name: /Dale Whitaker$/, checked: true })).toHaveCount(4);
  await shot("person-mentioned");

  await c.picture.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(page.getByText("Making the picture…")).toBeVisible();
  await expect(c.frame).toHaveAccessibleName(/^Picture v1 in the cover/);
  await expect(c.picture.getByRole("button", { name: "Generate again" })).toBeVisible();
  await expect(c.history.getByRole("radio", { name: /Picture v1/ })).toContainText("Generated");
  await shot("picture-generated");
});

test("A teammate generates the hook lettering, drags it into place and resizes it", async ({ page, shot }) => {
  await openReel(page, "reel-cricket");
  const c = cover(page);
  await expect(c.hook.getByText("“What a roof cricket does?”")).toBeVisible();
  await c.hook.getByRole("textbox", { name: /Describe the look/ }).fill("Big bold white letters, the key word in yellow");
  await c.hook.getByRole("button", { name: "Generate", exact: true }).scrollIntoViewIfNeeded();
  await shot("hook-look-described");

  await c.hook.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(c.hook.getByRole("button", { name: "Making the hook…" })).toBeVisible();
  await expect(c.layer).toBeVisible();
  await expect(c.layer).toHaveAttribute("aria-valuetext", "50% across, 26% down, 70% wide");
  await expect(c.hook.getByRole("button", { name: "Generate again" })).toBeVisible();
  await expect(c.hook.getByRole("radiogroup", { name: "Hook looks" }).getByRole("radio", { name: /Look 1/ })).toContainText("Generated");
  await shot("hook-generated");

  // Drag it down, onto the brick just above the cricket.
  await dragBy(page, c.layer, 0, 120);
  await expect(c.layer).toHaveAttribute("aria-valuetext", /^50% across, (4\d|5\d)% down, 70% wide$/);
  await shot("hook-dragged");

  // Then drag its corner out to make it bigger.
  await c.layer.hover();
  await dragBy(page, c.layer.locator(".cursor-nwse-resize"), 20, 0);
  await expect(c.layer).toHaveAttribute("aria-valuetext", /% down, (8\d|9\d)% wide$/);
  await expect(c.size).not.toHaveValue("70");
  await expect(c.hook.getByText(/^(8\d|9\d)% of the width$/)).toBeVisible();
  await shot("hook-resized");
});

test("A teammate uploads a see-through image as the hook", async ({ page, shot }) => {
  await openReel(page, "reel-cricket");
  const c = cover(page);
  await c.hook.getByRole("radiogroup", { name: "Where the hook's look comes from" }).getByRole("radio", { name: "Upload an image" }).click();
  const file = c.hook.getByLabel("Hook image");
  await expect(file).toBeVisible();
  await expect(c.hook.getByText("A PNG or WebP with a see-through background.", { exact: false })).toBeVisible();
  await file.scrollIntoViewIfNeeded();
  await shot("hook-upload-chosen");

  await pickFiles(page, file, [seeThroughHook("free-roof-check.png")]);
  // Only the lettering is kept: the see-through edges are trimmed off and the lettering is laid on the picture.
  await expect(c.layer.locator("img")).toBeVisible();
  await expect(c.layer).toHaveAttribute("aria-valuetext", "50% across, 26% down, 70% wide");
  await expect(c.size).toBeVisible();
  await shot("hook-uploaded");

  await dragBy(page, c.layer, 0, 150);
  await expect(c.layer).toHaveAttribute("aria-valuetext", /^50% across, (5\d|6\d)% down, 70% wide$/);
  await shot("hook-placed");
});

test("A teammate switches the hook off", async ({ page, shot }) => {
  await openReel(page, "reel-hail");
  await toStep(page, "Cover");
  const c = cover(page);
  await expect(c.onOff).toBeChecked();
  await expect(c.layer).toBeVisible();
  await c.onOff.hover();
  await shot("hook-on");

  await c.onOff.click();
  await expect(c.onOff).not.toBeChecked();
  await expect(c.layer).toHaveCount(0);
  await expect(c.hook.getByText("Off: the reel opens on the picture alone, with no words.")).toBeVisible();
  await shot("hook-off");

  // The switch is the Overlay step's too: it now says the hook is off, and waits to be checked again.
  await toStep(page, "Overlay");
  await expect(page.getByText("Off. Turn it on in Cover.", { exact: false })).toBeVisible();
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  await shot("overlay-says-off");
});

test("A teammate sees the cover as each app shows it, on the profile grid and playing", async ({ page, shot }) => {
  await openReel(page, "reel-hail");
  await toStep(page, "Cover");
  const c = cover(page);
  const app = (name: string) => c.shown.getByRole("radio", { name, exact: true });
  const where = (name: string) => c.where.getByRole("radio", { name, exact: true });
  await expect(app("Edit")).toBeChecked();
  await expect(page.getByText("Editing", { exact: true })).toBeVisible();

  await app("Facebook").click();
  await expect(where("Reels tab")).toBeChecked();
  await expect(page.getByRole("figure", { name: "Facebook reels tab with this cover" })).toContainText("Facebook's Reels tab shows the whole cover.");
  await shot("facebook-reels-tab");

  await where("Playing").click();
  await expect(page.getByRole("figure", { name: "The cover, playing" })).toBeVisible();
  await expect(page.getByLabel("Facebook's buttons and caption")).toBeAttached();
  await shot("facebook-playing");

  // Playing stays picked while switching apps.
  await app("Instagram").click();
  await expect(where("Playing")).toBeChecked();
  await expect(page.getByLabel("Instagram's buttons and caption")).toBeAttached();
  await shot("instagram-playing");

  await where("Profile grid").click();
  await expect(page.getByRole("figure", { name: "Instagram profile grid with this cover" })).toContainText("Instagram's grid shows only the middle 3:4.");
  await shot("instagram-profile-grid");

  await app("TikTok").click();
  await expect(page.getByRole("figure", { name: "TikTok profile grid with this cover" })).toContainText("TikTok's grid shows only the middle 3:4.");
  await where("Playing").click();
  await expect(page.getByLabel("TikTok's buttons and caption")).toBeAttached();
  await shot("tiktok-playing");

  await app("YouTube").click();
  await expect(page.getByLabel("YouTube's buttons and caption")).toBeAttached();
  await where("Shorts tab").click();
  await expect(page.getByRole("figure", { name: "YouTube shorts tab with this cover" })).toContainText("YouTube's Shorts tab shows only the middle 2:3.");
  await shot("youtube-shorts-tab");

  await app("Edit").click();
  await expect(c.frame).toBeVisible();
  await expect(c.where).toHaveCount(0);
  await shot("back-to-editing");
});

test("A teammate puts an earlier cover from History back in use", async ({ page, shot }) => {
  await openReel(page, "reel-hail");
  await toStep(page, "Cover");
  const c = cover(page);
  const dale = c.history.getByTitle("dale-on-roof.jpg");
  await expect(c.history.getByRole("radio")).toHaveCount(1);
  await expect(dale).toContainText("Saved");
  await expect(dale).toHaveAttribute("aria-checked", "true");
  await c.hookHeading.scrollIntoViewIfNeeded();
  await dale.hover();
  await shot("history-one-saved");

  await c.photos.getByTitle("truck-side.jpg (Company truck)").click();
  await expect(c.unsaved).toBeVisible();
  // Picking without saving leaves no trace in History.
  await expect(c.history.getByRole("radio")).toHaveCount(1);
  await c.save.click();
  await expect(c.unsaved).toBeHidden();
  await expect(c.history.getByRole("radio")).toHaveCount(2);
  await expect(c.history.getByTitle("truck-side.jpg")).toHaveAttribute("aria-checked", "true");
  await expect(steps(page).getByRole("button", { name: /Video/ })).toContainText("Out of date");
  await c.hookHeading.scrollIntoViewIfNeeded();
  await shot("truck-saved");

  await dale.click();
  await expect(dale).toHaveAttribute("aria-checked", "true");
  await expect(c.frame).toHaveAccessibleName(/^dale-on-roof\.jpg in the cover/);
  await expect(c.photos.getByTitle("dale-on-roof.jpg (Dale Whitaker)")).toHaveAttribute("aria-checked", "true");
  await expect(c.unsaved).toBeVisible();
  await c.hookHeading.scrollIntoViewIfNeeded();
  await shot("earlier-cover-back");

  await c.save.click();
  await expect(c.unsaved).toBeHidden();
  // The clips were made from this picture, so they're up to date again.
  await expect(steps(page).getByRole("button", { name: /Video/ })).not.toContainText("Out of date");
  await expect(c.history.getByRole("radio")).toHaveCount(2);
  await c.hookHeading.scrollIntoViewIfNeeded();
  await shot("earlier-cover-saved");
});

test("A teammate changes the cover picture after making clips and sees the whole chain out of date", async ({ page, shot }) => {
  await openReel(page, "reel-hail");
  await toStep(page, "Video");
  const clips = page.getByRole("list", { name: "Clips, in order" }).locator(":scope > li");
  await expect(clips).toHaveCount(3);
  await expect(page.getByText("Its picture changed")).toHaveCount(0);
  await shot("clips-made");

  await toStep(page, "Cover");
  const c = cover(page);
  await c.photos.getByTitle("dale-front.jpg (Dale Whitaker)").click();
  await expect(c.frame).toHaveAccessibleName(/^dale-front\.jpg in the cover/);
  await expect(c.unsaved).toBeVisible();
  await shot("new-picture-picked");

  await c.looksGood.click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(steps(page).getByRole("button", { name: /Video/ })).toContainText("Out of date");
  await expect(page.getByText("Cover picture changed after this video was made.")).toBeVisible();
  await expect(clips.nth(0)).toContainText("Its picture changed");
  // Clips 2 and 3 start where the clip before ends, so the whole chain shows out of date at once.
  await expect(clips.nth(1)).toContainText("Starts from a clip that's out of date");
  await expect(clips.nth(2)).toContainText("Starts from a clip that's out of date");
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await shot("whole-chain-out-of-date");
});
