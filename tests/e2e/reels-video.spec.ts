// A reel's Video step: clips, what each shows and says, their frames, takes and order, and the video model.
// Every journey works on Riverside Roofing's finished reel, "Three signs of hail damage" (reel-hail): its cover is
// accepted, so its clips can be generated. Its three clips are made (2, 1 and 3 takes), and clips 2 and 3 each start
// where the clip before ends. Generate is a mock on a 2.6 s timer, inside the default 5 s wait.
import type { Locator, Page } from "@playwright/test";
import { expect, images, pickFiles, test, toasted } from "./helpers";

// A journey here takes 5 to 12 s alone. In a run of every journey on a busy machine, the clip cards' videos come
// slowly and hold the connections the next pictures wait on, so a journey that opens a photo grid beside them took
// past 90 s. Each journey gets 3 minutes; each wait inside it stays 5 s.
test.describe.configure({ timeout: 180_000 });

// On a busy machine, a run of every journey answers several times slower than one file alone, and a file's first page
// load can take most of a minute. So the hail reel is opened once first, as the other Reels files do.
test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await page.goto(new URL("/v2/clients/riverside-roofing/reels/reel-hail", info.project.use.baseURL).href, { timeout: 110_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 110_000 });
  await page.close();
});

/** Opens the finished hail reel and goes back to its Video step. */
async function openVideo(page: Page) {
  await page.goto("/v2/clients/riverside-roofing/reels/reel-hail");
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Video/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(clips(page)).toHaveCount(3);
}

/** Every clip card, in order. */
const clips = (page: Page) => page.getByRole("list", { name: "Clips, in order" }).locator(":scope > li");

/** One clip's card, counting from 1 as the page does. */
const clip = (page: Page, n: number) => clips(page).nth(n - 1);

/** The page scrolls so this sits in the middle of the window, as a person scrolls to what they're looking at. */
const centre = (target: Locator) => target.evaluate((el) => el.scrollIntoView({ block: "center" }));

/** Adds a clip at the end of the list. */
async function addClip(page: Page) {
  await page.getByRole("button", { name: "Add a clip" }).click();
  await expect(clips(page)).toHaveCount(4);
  await expect(clip(page, 4)).toContainText("No take yet");
}

/** Types into a clip's "What we see", with "@" opening the list of people and objects to mention from. */
async function typeSee(page: Page, card: Locator, ...parts: ({ mention: string } | string)[]) {
  await card.getByRole("textbox", { name: /^What we see in clip/ }).click();
  for (const part of parts) {
    if (typeof part === "string") {
      await page.keyboard.type(part);
      continue;
    }
    await page.keyboard.type(`@${part.mention.slice(0, 3).toLowerCase()}`);
    await page.getByRole("listbox", { name: "People and objects" }).getByRole("option", { name: new RegExp(`^${part.mention}`) }).click();
  }
}

test("A teammate writes what a clip shows and what is said, sets its length and generates it", async ({ page, shot }) => {
  await openVideo(page);
  await addClip(page);
  const card = clip(page, 4);
  await expect(card.getByRole("button", { name: "Start frame: End of clip 3. Change it." })).toBeVisible();
  await centre(card);
  await shot("new-clip");

  await typeSee(page, card, { mention: "Dale Whitaker" }, "points at the new ridge vent and smiles at the camera.");
  await card.getByRole("button", { name: "Add a line" }).click();
  await expect(card.getByRole("combobox", { name: "Who says line 1" })).toHaveText("Dale Whitaker");
  await card.getByRole("textbox", { name: "Line 1" }).fill("This ridge vent lets the attic breathe, so your shingles last years longer.");
  // The clip names itself from what it shows.
  await expect(card.getByTitle("Rename")).toHaveText("Dale points new ridge vent");
  await expect(card.getByText("About 6 s", { exact: true })).toBeVisible();
  await expect(card.getByText("The lines need about 6 s.")).toBeVisible();
  await centre(card);
  await shot("clip-written");

  const length = card.getByRole("slider");
  for (let i = 0; i < 3; i++) await length.press("ArrowRight");
  await expect(length).toHaveValue("8");
  await expect(card.getByText("Length 8 s")).toBeVisible();
  await expect(card.getByText("The lines need about 6 s.")).toHaveCount(0);
  await centre(card);
  await shot("length-set");

  await card.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(card.getByLabel("Making", { exact: true })).toBeVisible();
  await expect(card.getByText("Take 1 · 8 s")).toBeVisible();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  await expect(card.getByRole("button", { name: "Generate again" })).toBeVisible();
  await expect(page.getByText("4 clips · 23 s")).toBeVisible();
  await centre(card);
  await shot("clip-generated");
});

test("A teammate mentions a person in a clip and chooses which of their photos are sent", async ({ page, shot }) => {
  await openVideo(page);
  await addClip(page);
  const card = clip(page, 4);
  const refs = card.getByText("Reference photos").locator("xpath=ancestor::div[contains(@class,'border-dashed')][1]");
  await card.getByRole("textbox", { name: "What we see in clip 4" }).click();
  await page.keyboard.type("@mar");
  const list = page.getByRole("listbox", { name: "People and objects" });
  await expect(list.getByRole("option")).toHaveText([/Marisol Vega\s*Person · 3 photos/]);
  // The clip names itself from whatever is typed so far, a moment after typing stops, the half-typed mention too.
  await expect(card.getByTitle("Rename")).toHaveText("@mar");
  await shot("mention-list");

  await page.keyboard.press("Enter");
  await expect(list).toBeHidden();
  await page.keyboard.type("waves from the porch steps.");
  const photos = refs.getByRole("checkbox");
  await expect(photos).toHaveCount(3);
  await expect(photos.and(page.locator('[aria-checked="true"]'))).toHaveCount(3);
  await expect(refs).toContainText("3 of 10 sent");
  await expect(card.getByTitle("Rename")).toHaveText("Marisol waves porch steps");
  await centre(refs);
  await shot("her-photos-ticked");

  const desk = refs.getByRole("checkbox", { name: "marisol-front-desk.jpg, Marisol Vega" });
  await desk.click();
  await expect(desk).toHaveAttribute("aria-checked", "false");
  await expect(refs).toContainText("2 of 10 sent");
  await expect(refs).toContainText("1 not sent. Click a photo to send it or leave it out.");
  await shot("one-photo-left-out");

  await refs.getByRole("button", { name: "Add a photo" }).click();
  const picker = page.getByRole("dialog", { name: "Add a reference photo to clip 4" });
  await expect(picker.getByRole("radiogroup", { name: "Reference photo to add" })).toBeVisible();
  await shot("add-a-photo");

  await pickFiles(page, picker.getByText("Upload", { exact: true }), images("marisol-uniform.png"));
  await expect(picker).toBeHidden();
  const upload = refs.getByRole("checkbox", { name: "marisol-uniform.png, Uploaded for this reel" });
  await expect(upload).toHaveAttribute("aria-checked", "true");
  await expect(refs).toContainText("3 of 10 sent");
  await centre(refs);
  await shot("upload-sent-too");
});

test("A teammate hears a clip's lines before generating it", async ({ page, shot }) => {
  // "Hear the lines" speaks each line with the browser's own voice (speechSynthesis), lower for a man and higher for a
  // woman, and shows nothing on the page. This keeps a note of what it was asked to say and still lets the browser say it.
  await page.addInitScript(() => {
    const said: { text: string; pitch: number }[] = [];
    (window as unknown as { said: typeof said }).said = said;
    const speak = window.speechSynthesis.speak.bind(window.speechSynthesis);
    window.speechSynthesis.speak = (u: SpeechSynthesisUtterance) => {
      said.push({ text: u.text, pitch: Math.round(u.pitch * 100) / 100 });
      speak(u);
    };
  });
  const heard = () => page.evaluate(() => (window as unknown as { said: { text: string; pitch: number }[] }).said);
  await openVideo(page);
  await addClip(page);
  const card = clip(page, 4);
  await typeSee(page, card, { mention: "Dale Whitaker" }, "looks up at the gutters and shakes his head.");
  await card.getByRole("button", { name: "Add a line" }).click();
  await card.getByRole("textbox", { name: "Line 1" }).fill("Clogged gutters push water right under your shingles.");
  const hear = card.getByRole("button", { name: "Hear the lines" });
  await expect(hear).toBeVisible();
  await expect(card.getByTitle("Rename")).toHaveText("Dale looks gutters shakes head");
  await expect(card).toContainText("No take yet");
  await centre(card);
  await shot("line-written");

  await hear.click();
  await expect.poll(heard).toEqual([{ text: "Clogged gutters push water right under your shingles.", pitch: 0.85 }]);
  await expect(card.getByRole("button", { name: "Generate", exact: true })).toBeEnabled();
  await shot("lines-heard");

  await card.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(card.getByText("Take 1 · 5 s")).toBeVisible();
  await expect(card.getByText("In Dale's voice")).toBeVisible();
  await centre(card);
  await shot("generated-after-hearing");
});

test("A teammate adds a clip that starts where the clip before it ends", async ({ page, shot }) => {
  await openVideo(page);
  const last = clip(page, 3);
  await expect(last.getByText("Take 3 · 4 s")).toBeVisible();
  await centre(last);
  await shot("last-clip");

  await addClip(page);
  const card = clip(page, 4);
  const start = card.getByRole("button", { name: "Start frame: End of clip 3. Change it." });
  await expect(start.locator("img")).toHaveAttribute("src", "/v2-seed/riverside/takes/take-2-last.jpg");
  await centre(card);
  await shot("new-clip-starts-at-end-of-clip-3");

  await start.click();
  const picker = page.getByRole("dialog", { name: "Start frame of clip 4" });
  const from = picker.getByRole("radiogroup", { name: "Start from" });
  await expect(from.getByRole("radio")).toHaveText([/The cover's picture/, /End of clip 3\s*Its last frame, so the two join up/]);
  await expect(from.getByRole("radio", { name: /End of clip 3/ })).toHaveAttribute("aria-checked", "true");
  await shot("start-frame-choices");

  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await typeSee(page, card, "The camera pulls back from the ", { mention: "Company truck" }, "to show the whole house.");
  await card.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(card.getByText("Take 1 · 5 s")).toBeVisible();
  await expect(card.getByTitle("Rename")).toHaveText("Camera pulls back company truck");
  await expect(card.getByRole("button", { name: "Start frame: End of clip 3. Change it." })).toBeVisible();
  await centre(card);
  await shot("carried-on-clip-made");
});

test("A teammate starts a clip from an image and ends it on an image", async ({ page, shot }) => {
  await openVideo(page);
  await addClip(page);
  const card = clip(page, 4);
  await card.getByRole("button", { name: "Start frame: End of clip 3. Change it." }).click();
  const startPicker = page.getByRole("dialog", { name: "Start frame of clip 4" });
  await startPicker.getByRole("searchbox", { name: "Search: Image clip 4 starts from" }).fill("truck-rear");
  const photos = startPicker.getByRole("radiogroup", { name: "Image clip 4 starts from" }).getByRole("radio");
  await expect(photos).toHaveCount(1);
  await expect(photos).toHaveAttribute("title", "truck-rear.jpg (Company truck)");
  await shot("start-image-found");

  await photos.click();
  await expect(startPicker).toBeHidden();
  await card.getByRole("button", { name: "End frame: Free. Change it." }).click();
  const endPicker = page.getByRole("dialog", { name: "End frame of clip 4" });
  await expect(endPicker.getByRole("radio", { name: /Wherever it ends/ })).toHaveAttribute("aria-checked", "true");
  await shot("end-frame-choices");

  await pickFiles(page, endPicker.getByText("Upload", { exact: true }), images("house-at-dusk.png"));
  await expect(endPicker).toBeHidden();
  await expect(card.getByRole("button", { name: "Start frame: truck-rear.jpg. Change it." })).toBeVisible();
  await expect(card.getByRole("button", { name: "End frame: house-at-dusk.png. Change it." })).toBeVisible();
  await centre(card);
  await shot("both-frames-picked");

  await typeSee(page, card, "The ", { mention: "Company truck" }, "drives off and the camera rises over the house at dusk.");
  await card.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(card.getByText("Take 1 · 5 s")).toBeVisible();
  await expect(card.getByTitle("Rename")).toHaveText("Company truck drives off camera");
  await centre(card);
  await shot("clip-made-between-images");
});

test("A teammate generates a clip again and looks back at an earlier take", async ({ page, shot }) => {
  await openVideo(page);
  const card = clip(page, 3);
  await expect(card.getByText("Take 3 · 4 s")).toBeVisible();
  await expect(card.getByText("Earlier takes (2)")).toBeVisible();
  await centre(card);
  await shot("clip-with-three-takes");

  await card.getByRole("button", { name: "Generate again" }).click();
  await expect(card.getByLabel("Making", { exact: true })).toBeVisible();
  await expect(card.getByText("Take 4 · 4 s")).toBeVisible();
  await expect(card.getByText("Earlier takes (3)")).toBeVisible();
  await centre(card);
  await shot("fourth-take");

  await card.getByText("Earlier takes (3)").click();
  const earlier = card.locator("details").getByRole("listitem");
  await expect(earlier).toHaveText([/Take 3\s*Show/, /Take 2\s*Show/, /Take 1\s*Show/]);
  await earlier.filter({ hasText: "Take 2" }).getByRole("button", { name: "Show" }).click();
  await expect(card.getByText("Take 2 · 4 s")).toBeVisible();
  await expect(card.getByRole("button", { name: "Watch take 2 of Dale climbs down by the truck" })).toBeVisible();
  await expect(earlier.filter({ hasText: "Take 2" }).getByRole("button")).toHaveText(["Back to latest", "Use this take"]);
  await centre(card);
  await shot("earlier-take-shown");

  await card.getByRole("button", { name: "Back to latest" }).click();
  await expect(card.getByText("Take 4 · 4 s")).toBeVisible();
  await shot("back-to-latest");
});

test("A teammate moves a clip and sees the clips chained after it out of date until they are made again", async ({ page, shot }) => {
  await openVideo(page);
  await expect(clips(page).getByTitle("Rename")).toHaveText(["Dale holds up a dented shingle", "Thumb over the hail dents", "Dale climbs down by the truck"]);
  const handle = page.getByRole("button", { name: "Move Dale climbs down by the truck. Space to pick up." });
  await centre(handle);
  await shot("three-clips");

  // Drag clip 3 by its handle up past the middle of clip 2, with the mouse held down.
  const box = await handle.boundingBox();
  if (!box) throw new Error("The drag handle isn't on screen.");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 340, { steps: 12 });
  await expect(clip(page, 3)).toHaveClass(/shadow-2xl/);
  await shot("dragging-clip-3-up");

  await page.mouse.up();
  await toasted(page, 'Moved "Dale climbs down by the truck" to position 2');
  await toasted(page, "2 clips start where the clip before ends, so they need making again.");
  await expect(clips(page).getByTitle("Rename")).toHaveText(["Dale holds up a dented shingle", "Dale climbs down by the truck", "Thumb over the hail dents"]);
  await expect(clip(page, 2)).toContainText("Its picture changed");
  await expect(clip(page, 3)).toContainText("Its picture changed");
  await expect(clip(page, 1)).not.toContainText("Its picture changed");
  await expect(page.getByText("A picture a clip starts or ends on changed. Make the marked clips again.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await centre(clip(page, 2).getByTitle("Rename"));
  await shot("moved-and-out-of-date");

  await clip(page, 2).getByRole("button", { name: "Generate again" }).click();
  await expect(clip(page, 2).getByText("Take 4 · 4 s")).toBeVisible();
  await expect(clip(page, 2)).not.toContainText("Its picture changed");
  // Clip 3 starts where clip 2 ends, and clip 2 has a new take, so clip 3 still needs making again.
  await expect(clip(page, 3)).toContainText("Its picture changed");
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await centre(clip(page, 3).getByTitle("Rename"));
  await shot("one-made-again");

  await clip(page, 3).getByRole("button", { name: "Generate again" }).click();
  await expect(clip(page, 3).getByText("Take 2 · 5 s")).toBeVisible();
  await expect(clips(page).getByText("Its picture changed")).toHaveCount(0);
  await expect(page.getByText("A picture a clip starts or ends on changed. Make the marked clips again.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await shot("all-made-again");
});

test("A teammate deletes a clip after being asked first", async ({ page, shot }) => {
  await openVideo(page);
  const card = clip(page, 2);
  await expect(page.getByText("3 clips · 15 s")).toBeVisible();
  await centre(card);
  await shot("clip-2");

  await card.getByRole("button", { name: "Delete clip 2" }).click();
  const ask = page.getByRole("alertdialog", { name: "Delete “Thumb over the hail dents”?" });
  await expect(ask).toContainText("Its 1 take, lines and pictures go with it. Clip 3 starts where this one ends, so it will need making again.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep clip" }).click();
  await expect(ask).toBeHidden();
  await expect(clips(page)).toHaveCount(3);
  await card.getByRole("button", { name: "Delete clip 2" }).click();
  await ask.getByRole("button", { name: "Delete clip" }).click();
  await expect(ask).toBeHidden();
  await expect(clips(page)).toHaveCount(2);
  await expect(clips(page).getByTitle("Rename")).toHaveText(["Dale holds up a dented shingle", "Dale climbs down by the truck"]);
  await expect(page.getByText("2 clips · 10 s")).toBeVisible();
  await expect(clip(page, 2)).toContainText("Its picture changed");
  await expect(clip(page, 2).getByRole("button", { name: "Start frame: End of clip 1. Change it." })).toBeVisible();
  await centre(clip(page, 2));
  await shot("clip-deleted");
});

test("A teammate picks another video model", async ({ page, shot }) => {
  await openVideo(page);
  const model = page.getByRole("combobox", { name: "Video model" });
  await expect(model).toHaveText(/^Kling 4\.0\s*3–30 s$/);
  await expect(page.getByText("3–30 s a clip · 720p · always with sound · the default")).toBeVisible();
  await expect(clip(page, 1)).toContainText("4 of 10 sent");
  await shot("kling-by-default");

  await model.click();
  await expect(page.getByRole("option")).toHaveText([
    /^Veo 3\.1\s*4–8 s$/,
    /^Kling 4\.0\s*3–30 s$/,
    /^Seedance 2\.0\s*4–15 s$/,
    /^Seedance 2\.0 Fast\s*4–15 s$/,
    /^Seedance 2\.0 Mini\s*4–15 s$/,
    /^Seedance 2\.5\s*4–30 s$/,
    /^Seedance 2\.5 Flash\s*4–30 s$/,
    /^Wan 3\.0\s*2–30 s$/,
    /^Gemini Omni 1\.1 Flash\s*3–10 s$/,
    /^Happy Horse 1\.1\s*3–15 s$/,
  ]);
  await shot("models-listed");

  await page.getByRole("option", { name: /^Veo 3\.1/ }).click();
  await expect(model).toHaveText(/^Veo 3\.1\s*4–8 s$/);
  await expect(page.getByText("4–8 s a clip · 720p · always with sound", { exact: true })).toBeVisible();
  // Veo 3.1 takes 3 reference photos, so each clip keeps its first 3 and the rest are left out.
  await expect(clip(page, 1)).toContainText("3 of 3 sent");
  await expect(clips(page).getByText("Changed since its take")).toHaveCount(3);
  await shot("veo-picked");

  const third = clip(page, 3);
  await expect(third).toContainText("3 of 3 sent");
  await expect(third.getByRole("checkbox").and(page.locator('[aria-checked="true"]'))).toHaveCount(3);
  await expect(third.getByRole("checkbox", { name: "truck-rear.jpg, Company truck" })).toBeDisabled();
  await expect(third.getByRole("button", { name: "Add a photo" })).toBeDisabled();
  await centre(third.getByText("Reference photos"));
  await shot("fewer-reference-photos");
});

test("A teammate has two people take turns speaking in one clip", async ({ page, shot }) => {
  await openVideo(page);
  await addClip(page);
  const card = clip(page, 4);
  await typeSee(page, card, { mention: "Dale Whitaker" }, "and ", { mention: "Marisol Vega" }, "talk on the porch, then both look at the camera.");
  await expect(card.getByTitle("Rename")).toHaveText("Dale Marisol talk porch");

  await card.getByRole("button", { name: "Add a line" }).click();
  await expect(card.getByRole("combobox", { name: "Who says line 1" })).toHaveText("Dale Whitaker");
  await card.getByRole("textbox", { name: "Line 1" }).fill("Marisol books every inspection herself.");
  // The next line goes to the other person in the shot.
  await card.getByRole("button", { name: "Add a line" }).click();
  await expect(card.getByRole("combobox", { name: "Who says line 2" })).toHaveText("Marisol Vega");
  await card.getByRole("textbox", { name: "Line 2" }).fill("Call us and we will be there this week.");
  await expect(card.getByText("About 7 s", { exact: true })).toBeVisible();
  await centre(card);
  await shot("two-people-take-turns");

  const length = card.getByRole("slider");
  for (let i = 0; i < 2; i++) await length.press("ArrowRight");
  await expect(card.getByText("Length 7 s")).toBeVisible();
  await card.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(card.getByText("Take 1 · 7 s")).toBeVisible();
  await expect(card.getByText("Dale and Marisol, each in their own voice")).toBeVisible();
  await centre(card);
  await shot("made-in-two-voices");
});
