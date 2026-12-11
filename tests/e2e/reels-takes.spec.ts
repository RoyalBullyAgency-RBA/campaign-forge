// A clip's take on the Video step, from the rules agreed on 11 Dec: a take goes through saved stages (asked for, clip
// arrived, voices on) and carries on from the last one; the voices can be put on again without a new clip; a take is
// never thrown away; and a clip is out of date when what it was made from changed, the clip it starts from included.
// Every journey works on Riverside Roofing's finished hail reel (reel-hail): three made clips with 2, 1 and 3 takes,
// clips 2 and 3 each starting where the clip before ends, and Dale speaking in all three. The mock makes a clip in
// 2.6 s and puts its voices on in 1.8 s, inside the default 5 s wait.
import { expect, test, toasted } from "./helpers";
import { centre, clip, clips, nextClip, openVideo, takeStrip, voiceChangedInProfile } from "./reels-cases.helpers";

// The first journey in a run also waits for the dev server to compile the app on its first page load.
test.describe.configure({ timeout: 60_000 });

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
  await centre(card);
  await shot("making-the-clip");

  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Words/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "1. Words" })).toBeVisible();
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Video/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(takeStrip(clip(page, 3))).toContainText(/Making the clip…|Changing the voices…/);
  await centre(clip(page, 3));
  await shot("still-going");

  await expect(takeStrip(clip(page, 3))).toContainText("Changing the voices…");
  await expect(takeStrip(clip(page, 3))).toContainText("The clip has arrived.");
  await centre(clip(page, 3));
  await shot("changing-the-voices");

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

test("A teammate changes a clip and sees every clip chained after it out of date until the change is undone", async ({ page, shot }) => {
  await openVideo(page);
  await expect(clips(page).getByText("In Dale's voice")).toHaveCount(3);
  await clip(page, 1).getByRole("textbox", { name: "Line 1" }).fill("See these dents? That's hail damage.");
  await expect(clip(page, 1)).toContainText("Changed since its take");
  await expect(clip(page, 2)).toContainText("Starts from a clip that's out of date");
  await expect(clip(page, 3)).toContainText("Starts from a clip that's out of date");
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await expect(clip(page, 2).getByRole("button", { name: "Generate again" })).toBeDisabled();
  await centre(clip(page, 2));
  await shot("whole-chain-out-of-date");

  await page.getByRole("button", { name: "Undo changes" }).click();
  await toasted(page, "Changes to Video undone");
  await expect(clip(page, 1).getByRole("textbox", { name: "Line 1" })).toHaveValue("See these little dents? That's hail, and most people never spot it.");
  await expect(clips(page).getByText("Starts from a clip that's out of date")).toHaveCount(0);
  await expect(clips(page).getByText("Changed since its take")).toHaveCount(0);
  await expect(clips(page).getByText("In Dale's voice")).toHaveCount(3);
  await centre(clip(page, 2));
  await shot("nothing-out-of-date");
});

test("A teammate makes a clip again, then puts its earlier take back in use and the clips after it are fine again", async ({ page, shot }) => {
  await openVideo(page);
  const first = clip(page, 1);
  await first.getByRole("button", { name: "Generate again" }).click();
  await expect(first.getByText(/^Take 3 · \d+ s$/)).toBeVisible();
  await expect(takeStrip(first)).toBeHidden();
  await expect(clip(page, 2)).toContainText("Its picture changed");
  await expect(clip(page, 3)).toContainText("Starts from a clip that's out of date");
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await centre(clip(page, 2));
  await shot("clips-after-it-out-of-date");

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
  await expect(clips(page).getByText("Starts from a clip that's out of date")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await centre(clip(page, 2));
  await shot("earlier-take-in-use-and-chain-fine");
});
