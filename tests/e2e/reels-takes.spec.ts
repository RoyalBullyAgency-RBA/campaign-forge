// A clip's take on the Video step, from the rules agreed on 11 Dec: a take goes through saved stages (asked for, clip
// arrived, voices on) and carries on from the last one; the voices can be put on again without a new clip; a take is
// never thrown away; and a clip is out of date when one of its own three parts changed (the frame it starts on, the
// clip itself, the frame it ends on). Clips meet only at a frame.
// Every journey works on Riverside Roofing's finished hail reel (reel-hail): three made clips with 2, 1 and 3 takes,
// clips 2 and 3 each starting where the clip before ends, and Dale speaking in all three. The mock makes a clip in
// 2.6 s and puts its voices on in 1.8 s, inside the default 5 s wait.
import type { Page } from "@playwright/test";
import { expect, test } from "./helpers";
import { centre, clip, clips, nextClip, openVideo, takeStrip, voiceChangedInProfile } from "./reels-cases.helpers";

// In a run of every journey on a busy machine these took 30 to 60 s each, against 5 to 10 s on their own: the dev
// server answers slowly. So the hail reel is opened once first, as the other Reels files do, and each journey has 90 s.
test.describe.configure({ timeout: 90_000 });

test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await page.goto(new URL("/v2/clients/riverside-roofing/reels/reel-hail", info.project.use.baseURL).href, { timeout: 110_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 110_000 });
  await page.close();
});

test("A teammate redoes the voices on a made clip and keeps its video", async ({ page, shot }) => {
  await openVideo(page);
  const card = clip(page, 3);
  await expect(card.getByText("Take 3 · 4 s")).toBeVisible();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  const redo = card.getByRole("button", { name: "Redo the voices" });
  await expect(redo).toBeEnabled();
  await centre(card);
  await shot("made-clip");

  await redo.click();
  await expect(takeStrip(card)).toContainText("Changing the voices…");
  await expect(takeStrip(card)).toContainText("The video and the lips stay as they are.");
  await centre(card);
  await shot("changing-the-voices");

  await expect(takeStrip(card)).toBeHidden();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  // The same take: no new clip was made.
  await expect(card.getByText("Take 3 · 4 s")).toBeVisible();
  await expect(card.getByText("Earlier takes (2)")).toBeVisible();
  await centre(card);
  await shot("voices-on-again");
});

test("A teammate sees a voice changed in the Profile on the clips made before it and redoes their voices", async ({ page, shot }) => {
  await openVideo(page);
  await expect(clips(page).getByText("Voice changed since this take")).toHaveCount(0);
  await voiceChangedInProfile(page);
  await expect(clips(page).getByText("Voice changed since this take")).toHaveCount(3);
  const card = clip(page, 1);
  await expect(takeStrip(card)).toContainText("Dale's voice changed in the Profile since this take.");
  await expect(takeStrip(card)).toContainText("The take still plays in the old voice.");
  await centre(card);
  await shot("voice-changed");

  await takeStrip(card).getByRole("button", { name: "Redo the voices" }).click();
  await expect(takeStrip(card)).toContainText("Changing the voices…");
  await expect(takeStrip(card)).toBeHidden();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  await expect(card.getByText(/^Take 2 · \d+ s$/)).toBeVisible();
  // Only clip 1's voices were put on again; the other two still say so.
  await expect(clips(page).getByText("Voice changed since this take")).toHaveCount(2);
  await centre(card);
  await shot("clip-1-in-the-new-voice");
});

test("A teammate watches a clip being made, leaves the step and finds it still going on coming back", async ({ page, shot }) => {
  await openVideo(page);
  const card = clip(page, 3);
  await card.getByRole("button", { name: "Generate again" }).click();
  await expect(takeStrip(card)).toContainText(/Making the clip… \d:\d\d/);
  await expect(takeStrip(card)).toContainText("You can leave this page: it's here when you come back.");
  // Leave at once: the mock's take lands in about 4 s, and a made take is an unsaved change to Video, which would ask
  // before leaving. The strip is shot on coming back, while it's still going.
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Words/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "1. Words" })).toBeVisible();
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Video/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(takeStrip(clip(page, 3))).toContainText(/Making the clip…|Changing the voices…/);
  await centre(clip(page, 3));
  await shot("still-going");

  // The voices stage that follows is shot in the redo-the-voices journeys: here the mock's 1.8 s of it can pass while
  // the screenshot above is taken on a busy machine.
  await expect(clip(page, 3).getByText("Take 4 · 4 s")).toBeVisible();
  await expect(takeStrip(clip(page, 3))).toBeHidden();
  await expect(clip(page, 3).getByText("In Dale's voice")).toBeVisible();
  await centre(clip(page, 3));
  await shot("take-made");
});

test("A teammate tries a clip again after Leonardo fails to make it", async ({ page, shot }) => {
  await openVideo(page);
  await nextClip(page, "Leonardo fails");
  const card = clip(page, 3);
  await card.getByRole("button", { name: "Generate again" }).click();
  await expect(takeStrip(card)).toContainText("Making the clip…");
  await expect(takeStrip(card)).toContainText("Clip 3 wasn't made.");
  await expect(takeStrip(card)).toContainText("Take 3 is still the one in use.");
  await expect(card.getByText("Take 3 · 4 s")).toBeVisible();
  await centre(card);
  await shot("clip-not-made");

  await takeStrip(card).getByRole("button", { name: "Try again" }).click();
  await expect(takeStrip(card)).toContainText("Making the clip…");
  await expect(card.getByText("Take 4 · 4 s")).toBeVisible();
  await expect(takeStrip(card)).toBeHidden();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  await centre(card);
  await shot("made-on-the-second-try");
});

test("A teammate redoes the voices on a clip whose lines were heard wrong", async ({ page, shot }) => {
  await openVideo(page);
  await nextClip(page, "Lines heard wrong");
  const card = clip(page, 3);
  await card.getByRole("button", { name: "Generate again" }).click();
  await expect(card.getByText("Take 4 · 4 s")).toBeVisible();
  await expect(takeStrip(card)).toContainText("Voices not changed.");
  await expect(takeStrip(card)).toContainText("It plays in the model's own voice.");
  await expect(takeStrip(card).getByRole("button")).toHaveText(["Redo the voices", "Generate again"]);
  await centre(card);
  await shot("voices-not-changed");

  await takeStrip(card).getByRole("button", { name: "Redo the voices" }).click();
  await expect(takeStrip(card)).toContainText("Changing the voices…");
  await expect(takeStrip(card)).toBeHidden();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  await expect(card.getByText("Take 4 · 4 s")).toBeVisible();
  await centre(card);
  await shot("voices-on");
});

test("A teammate comes back after closing the tab while a clip was made and its voices finish", async ({ page, shot }) => {
  await openVideo(page);
  await nextClip(page, "Tab closed halfway");
  const card = clip(page, 3);
  await card.getByRole("button", { name: "Generate again" }).click();
  await expect(takeStrip(card)).toContainText("Making the clip…");
  await expect(takeStrip(card)).toContainText("Finishing the voices on clip 3…");
  await expect(takeStrip(card)).toContainText("so the clip isn't made or paid for again.");
  await centre(card);
  await shot("finishing-the-voices");

  await expect(card.getByText("Take 4 · 4 s")).toBeVisible({ timeout: 8_000 });
  await expect(takeStrip(card)).toBeHidden();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  await centre(card);
  await shot("take-made");
});

/** Makes a clip again and waits for its next take, voices on. */
async function makeAgain(page: Page, n: number, take: number) {
  await clip(page, n).getByRole("button", { name: "Generate again" }).click();
  await expect(clip(page, n).getByText(new RegExp(`^Take ${String(take)} · [0-9]+ s$`))).toBeVisible();
  await expect(takeStrip(clip(page, n))).toBeHidden();
}

/** The clips out of date because the frame they start on isn't the one their take was made from. */
const startChanged = (page: Page) => clips(page).filter({ hasText: "Its picture changed" });

test("A teammate makes a clip again that ends wherever it ends and sees only the clip right below it out of date", async ({ page, shot }) => {
  await openVideo(page);
  await expect(clip(page, 1).getByRole("button", { name: "End frame: Free. Change it." })).toBeVisible();
  await clip(page, 1).getByRole("textbox", { name: "Line 1" }).fill("See these dents? That's hail damage.");
  // Editing a clip marks only that clip: nothing below it changes until it's made again.
  await expect(clip(page, 1)).toContainText("Changed since its take");
  await expect(startChanged(page)).toHaveCount(0);
  await centre(clip(page, 1));
  await shot("clip-1-edited");

  await makeAgain(page, 1, 3);
  await expect(clip(page, 1)).not.toContainText("Changed since its take");
  // Clip 1's new take ends on a new frame, so clip 2, which starts there, is out of date. Clip 3 still starts on the
  // frame clip 2's take ends on, so it's as it was.
  await expect(clip(page, 2)).toContainText("Its picture changed");
  await expect(startChanged(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await centre(clip(page, 2));
  await shot("only-clip-2-out-of-date");

  await makeAgain(page, 2, 2);
  await expect(clip(page, 3)).toContainText("Its picture changed");
  await expect(startChanged(page)).toHaveCount(1);
  await centre(clip(page, 3));
  await shot("then-only-clip-3");

  await makeAgain(page, 3, 4);
  await expect(startChanged(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await centre(clip(page, 3));
  await shot("all-made");
});

test("A teammate makes a clip again that ends on a picked image and the clip below it stays as it is", async ({ page, shot }) => {
  await openVideo(page);
  await clip(page, 1).getByRole("button", { name: "End frame: Free. Change it." }).click();
  const picker = page.getByRole("dialog", { name: "End frame of clip 1" });
  await picker.getByRole("searchbox").fill("truck-rear");
  await picker.getByRole("radiogroup", { name: "Image clip 1 ends on" }).getByRole("radio").first().click();
  await expect(picker).toBeHidden();
  await expect(clip(page, 1).getByRole("button", { name: "End frame: truck-rear.jpg. Change it." })).toBeVisible();
  // Clip 1 now ends on the image, so its take and clip 2's no longer meet: both need making.
  await expect(clip(page, 1)).toContainText("Its picture changed");
  await expect(clip(page, 2)).toContainText("Its picture changed");
  await centre(clip(page, 1));
  await shot("clip-1-ends-on-an-image");

  // Clip 2 starts on the image itself, so it can be made before clip 1.
  await makeAgain(page, 2, 2);
  await makeAgain(page, 1, 3);
  await makeAgain(page, 3, 4);
  await expect(startChanged(page)).toHaveCount(0);
  await centre(clip(page, 2));
  await shot("all-made-on-the-image");

  await clip(page, 1).getByRole("textbox", { name: "Line 1" }).fill("Look at these dents.");
  await makeAgain(page, 1, 4);
  // Clip 1 ends on the same image however often it's made again, so clip 2 is never touched by it.
  await expect(startChanged(page)).toHaveCount(0);
  await expect(clips(page).getByText("Changed since its take")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await centre(clip(page, 2));
  await shot("clip-1-made-again-clip-2-as-it-was");
});

test("A teammate makes a clip again, then puts its earlier take back in use and the clip below it is fine again", async ({ page, shot }) => {
  await openVideo(page);
  const first = clip(page, 1);
  await first.getByRole("button", { name: "Generate again" }).click();
  await expect(first.getByText(/^Take 3 · \d+ s$/)).toBeVisible();
  await expect(takeStrip(first)).toBeHidden();
  await expect(clip(page, 2)).toContainText("Its picture changed");
  await expect(clip(page, 3)).not.toContainText("Its picture changed");
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await centre(clip(page, 2));
  await shot("clip-below-out-of-date");

  await first.getByText("Earlier takes (2)").click();
  const earlier = first.locator("details").getByRole("listitem");
  await expect(earlier).toHaveText([/Take 2\s*Show/, /Take 1\s*Show/]);
  await earlier.filter({ hasText: "Take 2" }).getByRole("button", { name: "Show" }).click();
  await expect(earlier.filter({ hasText: "Take 2" }).getByRole("button")).toHaveText(["Back to latest", "Use this take"]);
  await centre(first);
  await shot("earlier-take-shown");

  await earlier.filter({ hasText: "Take 2" }).getByRole("button", { name: "Use this take" }).click();
  await expect(first.getByText(/^Take 2 · \d+ s$/)).toBeVisible();
  await expect(earlier).toHaveText([/Take 3\s*Show/, /Take 1\s*Show/]);
  await expect(clips(page).getByText("Its picture changed")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await centre(clip(page, 2));
  await shot("earlier-take-in-use-and-chain-fine");
});
