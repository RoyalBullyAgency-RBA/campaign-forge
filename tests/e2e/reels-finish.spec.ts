// A reel's last two steps: the Overlay laid on top of the clips by code, and Finish, where the reel is played,
// downloaded, traced to where each part comes from, and its post caption copied.
import { expect, pageHeading, pickFiles, section, test, toasted } from "./helpers";
import { FIRST_LOAD, frameShown, music, openHail, openStep, preview, showWholePreview, stepArea, strip } from "./reels-finish.helpers";

const CAPTION =
  "Three signs of hail damage. Free inspection from Riverside Roofing in Springfield. Comment ROOF and we'll DM you. #RiversideRoofing #RoofRepair #SpringfieldRoofing #homeowner";

// Opening a reel can take most of the default 30 s by itself (see FIRST_LOAD and openHail), so each journey gets 60 s.
test.describe.configure({ timeout: 90_000 });

// On a busy machine, a run of every journey answers several times slower than one file alone, and a file's first page
// load can take most of a minute. So the hail reel is opened once first, as the other Reels files do.
test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await page.goto(new URL("/v2/clients/riverside-roofing/reels/reel-hail", info.project.use.baseURL).href, { timeout: 110_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 110_000 });
  await page.close();
});

test("A teammate sets when the hook goes and jumps the preview to Start, Throughout and End card", async ({ page, shot }) => {
  await openHail(page, ["Overlay", 4]);
  const step = stepArea(page);
  const start = step.getByRole("region", { name: "Start" });
  const goneAt = start.getByRole("slider", { name: "How long the hook stays on screen" });
  const jump = step.getByRole("radiogroup", { name: "Jump to" });
  await expect(goneAt).toHaveValue("4");
  await expect(start.getByText("Gone at 4 s")).toBeVisible();
  await expect(jump.getByRole("radio", { name: "Start" })).toHaveAttribute("aria-checked", "true");
  await shot("hook-gone-at-4-s");

  // Drags the slider's knob from 4 s to 6 s. It runs 1 to 8 s, and the knob's middle sits 8 px in from either end.
  const box = await goneAt.boundingBox();
  if (!box) throw new Error("The hook slider isn't on screen");
  const at = (seconds: number) => ({ x: box.x + 8 + ((seconds - 1) / 7) * (box.width - 16), y: box.y + box.height / 2 });
  await page.mouse.move(at(4).x, at(4).y);
  await page.mouse.down();
  await page.mouse.move(at(6).x, at(6).y, { steps: 10 });
  await page.mouse.up();
  await expect(goneAt).toHaveValue("6");
  await expect(start.getByText("Gone at 6 s")).toBeVisible();
  await expect(step.getByRole("region", { name: "Throughout" })).toContainText("Top right, from when the hook goes (6 s).");
  await expect(step.getByText("Unsaved changes")).toBeVisible();
  await shot("hook-gone-at-6-s");

  await jump.getByRole("radio", { name: "Throughout" }).click();
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:06 of 0:26");
  await expect(preview(page).getByRole("img", { name: "Logo" })).toBeVisible();
  await expect(preview(page).getByText("Give Us a Call")).toBeVisible();
  await expect(step.getByRole("region", { name: "Throughout" }).getByText("In the preview")).toBeVisible();
  await frameShown(page);
  await shot("jumped-to-throughout");

  await jump.getByRole("radio", { name: "End card" }).click();
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:24 of 0:26");
  const endCard = preview(page).getByRole("figure", { name: "End card, end card" });
  await expect(endCard.getByRole("img", { name: "Riverside Roofing logo" })).toBeVisible();
  await expect(endCard).toContainText("(217) 555-0148");
  await shot("jumped-to-end-card");

  await jump.getByRole("radio", { name: "Start" }).click();
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:00 of 0:26");
  await expect(preview(page).getByRole("img", { name: "Logo" })).toHaveCount(0);
  await step.getByRole("button", { name: "Save", exact: true }).click();
  await expect(step.getByText("Unsaved changes")).toHaveCount(0);
  await expect(goneAt).toHaveValue("6");
  await frameShown(page);
  await shot("back-at-start-and-saved");
});

test("A teammate turns subtitles on and the logo, phone number and end card off", async ({ page, shot }) => {
  await openHail(page, ["Overlay", 4]);
  const step = stepArea(page);
  const subtitles = step.getByRole("switch", { name: "Subtitles" });
  const logo = step.getByRole("switch", { name: "Logo in the corner" });
  const phone = step.getByRole("switch", { name: "Phone in the corner" });
  const endCard = step.getByRole("switch", { name: "End card" });
  await step.getByRole("radiogroup", { name: "Jump to" }).getByRole("radio", { name: "Throughout" }).click();
  await expect(preview(page).getByRole("img", { name: "Logo" })).toBeVisible();
  await expect(preview(page).getByText("Give Us a Call")).toBeVisible();
  await expect(subtitles).not.toBeChecked();
  await frameShown(page);
  await shot("logo-and-phone-no-subtitles");

  await subtitles.click();
  await expect(subtitles).toBeChecked();
  await expect(preview(page)).toContainText("and most people never spot it.");
  await frameShown(page);
  await shot("subtitles-on");

  await logo.click();
  await phone.click();
  await endCard.click();
  await expect(logo).not.toBeChecked();
  await expect(phone).not.toBeChecked();
  await expect(endCard).not.toBeChecked();
  await expect(preview(page).getByRole("img", { name: "Logo" })).toHaveCount(0);
  await expect(preview(page).getByText("Give Us a Call")).toHaveCount(0);
  // Without the end card the reel ends with its last clip, and the strip has no End.
  await expect(preview(page)).toHaveAccessibleName(/ of 0:24$/);
  await expect(strip(page).getByText("End", { exact: true })).toHaveCount(0);
  // Switching the end card off leaves the preview on the reel's last frame, with Throughout already marked, so
  // Throughout alone doesn't move it: back to Start, then Throughout.
  const jump = step.getByRole("radiogroup", { name: "Jump to" });
  await jump.getByRole("radio", { name: "Start" }).click();
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:00 of 0:24");
  await jump.getByRole("radio", { name: "Throughout" }).click();
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:04 of 0:24");
  await expect(preview(page)).toContainText("and most people never spot it.");
  await expect(preview(page).getByRole("img", { name: "Logo" })).toHaveCount(0);
  await expect(preview(page).getByText("Give Us a Call")).toHaveCount(0);
  await frameShown(page);
  await shot("logo-phone-and-end-card-off");

  await step.getByRole("button", { name: "Save", exact: true }).click();
  await expect(step.getByText("Unsaved changes")).toHaveCount(0);
  await expect(step.getByText("Done", { exact: true })).toBeVisible();
  await shot("overlay-saved");

  await step.getByRole("button", { name: "Next" }).click();
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("5. Finish");
  const row = (group: string, part: string) => step.getByRole("region", { name: group }).locator("div").filter({ has: page.getByRole("term").getByText(part, { exact: true }) });
  await expect(row("Throughout", "Subtitles")).toContainText("The words people say, under them as they say them");
  await expect(row("Throughout", "Logo in the corner")).toContainText("Off");
  await expect(row("Throughout", "Phone in the corner")).toContainText("Off");
  await expect(row("End card", "End card")).toContainText("Off");
  await step.getByRole("region", { name: "Throughout" }).scrollIntoViewIfNeeded();
  await shot("finish-shows-what-is-off");
});

test("A teammate uploads music to play under the voices", async ({ page, shot }) => {
  await openHail(page, ["Overlay", 4]);
  const step = stepArea(page);
  const throughout = step.getByRole("region", { name: "Throughout" });
  await expect(throughout).toContainText("No music. Any length works: it's cut or faded to fit the reel, and plays quieter under the voices.");
  await throughout.getByRole("button", { name: "Upload music" }).scrollIntoViewIfNeeded();
  await shot("no-music");

  await pickFiles(page, throughout.getByRole("button", { name: "Upload music" }), [music("porch-swing-theme.wav", 40)]);
  await expect(throughout).toContainText(/porch-swing-theme\.wav · 0:40\. The reel is \d:\d\d, so it uses the first \d:\d\d and fades out over the last 2 s\. It plays quieter under the voices\./);
  await expect(throughout.getByRole("button", { name: "Replace" })).toBeVisible();
  await expect(throughout.getByRole("button", { name: "Remove" })).toBeVisible();
  await expect(step.getByText("Unsaved changes")).toBeVisible();
  await throughout.getByRole("button", { name: "Replace" }).scrollIntoViewIfNeeded();
  await frameShown(page);
  await shot("music-uploaded");

  await step.getByRole("button", { name: "Save", exact: true }).click();
  await expect(step.getByText("Unsaved changes")).toHaveCount(0);
  await expect(step.getByText("Done", { exact: true })).toBeVisible();
  await shot("music-saved");

  await step.getByRole("button", { name: "Next" }).click();
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("5. Finish");
  const musicRow = step.getByRole("region", { name: "Throughout" }).locator("div").filter({ has: page.getByRole("term").getByText("Music", { exact: true }) });
  await expect(musicRow).toContainText(/porch-swing-theme\.wav, fitted to \d:\d\d/);
  await musicRow.scrollIntoViewIfNeeded();
  await shot("finish-lists-the-music");
});

test("A teammate sees the reel inside each app's own buttons and caption", async ({ page, shot }) => {
  await openHail(page, ["Overlay", 4]);
  const step = stepArea(page);
  const apps = step.getByRole("radiogroup", { name: "How it's shown" });
  const chrome = (app: string) => preview(page).locator(`[aria-label="${app}'s buttons and caption"]`);
  await step.getByRole("radiogroup", { name: "Jump to" }).getByRole("radio", { name: "Throughout" }).click();
  await expect(preview(page).getByText("Give Us a Call")).toBeVisible();

  await apps.getByRole("radio", { name: "No app" }).click();
  await expect(step.getByText("No app", { exact: true }).last()).toBeVisible();
  await expect(preview(page).locator('[aria-label$="buttons and caption"]')).toHaveCount(0);
  await frameShown(page);
  await shot("no-app");

  const looks: [string, string][] = [
    ["Facebook", "Follow"],
    ["Instagram", "riversideroofing"],
    ["TikTok", "For You"],
    ["YouTube", "Subscribe"],
  ];
  for (const [app, mark] of looks) {
    await apps.getByRole("radio", { name: app }).click();
    await expect(apps.getByRole("radio", { name: app })).toHaveAttribute("aria-checked", "true");
    await expect(step.getByText(`As seen in ${app}`)).toBeVisible();
    await expect(chrome(app)).toContainText(mark);
    await expect(chrome(app)).toContainText(CAPTION);
    await frameShown(page);
    await shot(`as-seen-in-${app.toLowerCase()}`);
  }
});

test("A teammate plays the whole reel once and moves through its parts on the strip", async ({ page, shot }) => {
  // The reel plays in real time, 26 s, on top of opening it, so this journey runs longer than most.
  test.setTimeout(120_000);
  await openHail(page);
  await showWholePreview(page);
  const step = stepArea(page);
  const jump = step.getByRole("radiogroup", { name: "Jump to" });
  await expect(step.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await expect(strip(page)).toHaveAttribute("aria-valuetext", "0:00 of 0:26, start");
  await shot("ready-to-play");

  await step.getByRole("button", { name: "Play", exact: true }).click();
  await expect(step.getByRole("button", { name: "Pause" })).toBeVisible();
  // Past the hook, 4 s into playing, the logo and phone are on and the jump buttons have moved along to Throughout.
  await expect(jump.getByRole("radio", { name: "Throughout" })).toHaveAttribute("aria-checked", "true", { timeout: 15_000 });
  await expect(strip(page)).toHaveAttribute("aria-valuetext", /, clip 1$/);
  await expect(preview(page).getByText("Give Us a Call")).toBeVisible();
  await shot("playing-clip-1");

  // Clip 2 starts 8 s in.
  await expect(strip(page)).toHaveAttribute("aria-valuetext", /, clip 2$/, { timeout: 15_000 });
  await shot("playing-clip-2");

  // It plays once to the end card and stops there: 18 s more from clip 2, longer if a clip stops to load.
  await expect(step.getByRole("button", { name: "Play again from the start" })).toBeVisible({ timeout: 40_000 });
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:26 of 0:26");
  await expect(jump.getByRole("radio", { name: "End card" })).toHaveAttribute("aria-checked", "true");
  await expect(preview(page).getByRole("figure", { name: "End card, end card" })).toBeVisible();
  await shot("played-once-to-the-end-card");

  await strip(page).getByText("Clip 2", { exact: true }).click();
  await expect(strip(page)).toHaveAttribute("aria-valuetext", /, clip 2$/);
  await expect(step.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await frameShown(page);
  await shot("clicked-clip-2-on-the-strip");

  await strip(page).getByText("Clip 2", { exact: true }).dragTo(strip(page).getByText("Clip 3", { exact: true }));
  await expect(strip(page)).toHaveAttribute("aria-valuetext", /, clip 3$/);
  await frameShown(page);
  await shot("dragged-to-clip-3");

  await strip(page).getByText("Clip 3", { exact: true }).dragTo(strip(page).getByText("Clip 1", { exact: true }));
  await expect(strip(page)).toHaveAttribute("aria-valuetext", /, clip 1$/);
  await frameShown(page);
  await shot("dragged-back-to-clip-1");
});

test("A teammate downloads the finished reel as an MP4", async ({ page, shot }) => {
  // The download records the reel in this browser in real time: its 26 s, plus loading the clips first.
  test.setTimeout(300_000);
  await openHail(page);
  const step = stepArea(page);
  const file = "riverside-roofing-three-signs-of-hail-damage.mp4";
  await expect(step.getByRole("button", { name: "Download MP4" })).toBeEnabled();
  await expect(step.getByText(file, { exact: true })).toBeVisible();
  await shot("download-mp4");

  // The file comes about 27 s after the click: the time to load the clips and record the 26 s reel.
  const downloaded = page.waitForEvent("download", { timeout: 240_000 });
  await step.getByRole("button", { name: "Download MP4" }).click();
  await expect(step.getByRole("button", { name: "Exporting…" })).toBeDisabled();
  await expect(step.getByRole("progressbar", { name: "Export progress" })).toBeVisible();
  await expect(step.getByText("Making the file in this browser: it plays the reel through once (0:26). Keep this tab in front.")).toBeVisible();
  // The bar fills as the reel records, in real time: wait until it has started to fill. Recording waits for every
  // clip to load first, which on a busy machine took most of a minute while the players on the page were loading the
  // same files.
  await expect(step.getByRole("progressbar", { name: "Export progress" }).locator("div")).toHaveAttribute("style", /translateX\(-\d{1,2}%\)/, { timeout: 90_000 });
  await shot("exporting");

  const download = await downloaded;
  expect(download.suggestedFilename()).toBe(file);
  expect(await download.failure()).toBeNull();
  await toasted(page, `${file} downloaded`);
  await expect(step.getByRole("button", { name: "Download MP4" })).toBeEnabled();
  await shot("downloaded");
});

test("A teammate sees where each part of the reel comes from and opens its source", async ({ page, shot }) => {
  await openHail(page);
  const step = stepArea(page);
  const table = step.getByRole("heading", { name: "Where each part comes from" });
  await expect(step.getByRole("region", { name: "Start" })).toContainText("0–4 s");
  await expect(step.getByRole("region", { name: "Start" }).getByRole("button", { name: "Step 2 · Cover" })).toBeVisible();
  await expect(step.getByRole("region", { name: "Throughout" }).getByRole("link", { name: "Profile · Brand" })).toBeVisible();
  await expect(step.getByRole("region", { name: "End card" })).toContainText("(217) 555-0148 · office@riversideroofingil.com · riversideroofingil.com");
  await table.scrollIntoViewIfNeeded();
  await shot("where-each-part-comes-from");

  await step.getByRole("region", { name: "End card" }).getByRole("button", { name: /^End card/ }).click();
  await expect(preview(page).getByRole("figure", { name: "End card, end card" })).toBeVisible();
  await expect(step.getByRole("region", { name: "End card" }).getByText("In the preview")).toBeVisible();
  await shot("end-card-group-in-the-preview");

  await step.getByRole("region", { name: "Start" }).getByRole("button", { name: "Step 2 · Cover" }).click();
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("2. Cover");
  await shot("cover-step-opened");

  await openStep(page, "Finish", 5);
  await step.getByRole("region", { name: "Throughout" }).getByRole("link", { name: "Profile · Brand" }).click();
  await expect(page).toHaveURL(/\/v2\/clients\/riverside-roofing\/profile#brand$/);
  await expect(pageHeading(page)).toContainText("Riverside Roofing");
  await expect(section(page, "Brand").getByRole("heading", { level: 2 })).toBeInViewport();
  await expect(section(page, "Brand")).toContainText("riverside-logo-light.jpg");
  await shot("profile-brand-opened");
});

test("A teammate copies the post caption", async ({ page, shot }) => {
  await openHail(page);
  const step = stepArea(page);
  const copy = step.getByRole("button", { name: "Copy caption" });
  await expect(step.getByRole("paragraph").filter({ hasText: "Three signs of hail damage." })).toHaveText(CAPTION);
  await copy.scrollIntoViewIfNeeded();
  await shot("post-caption");

  await copy.click();
  await toasted(page, "Caption copied");
  // What pasting would put under the reel when posting it.
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(CAPTION);
  await shot("caption-copied");
});

test("A teammate finishes a reel and the reels list shows it as Finished", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/reels");
  const row = (title: string) => page.getByRole("row").filter({ hasText: title });
  await expect(row("What a roof cricket does")).toContainText("Step 2 of 5: Cover, to review", FIRST_LOAD);
  await expect(row("Three signs of hail damage")).toContainText("Finished");
  await shot("reels-list");

  await page.getByRole("link", { name: "What a roof cricket does" }).click();
  const step = stepArea(page);
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("2. Cover");
  await step.getByRole("button", { name: /Looks good/ }).click();
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("3. Video");

  // Each clip is made on its own, a mock take a few seconds long. Clip 2 starts where clip 1 ends, so clip 1 goes first.
  const clips = step.getByRole("list", { name: "Clips, in order" }).locator(":scope > li");
  await expect(clips).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await clips.nth(i).getByRole("button", { name: "Generate", exact: true }).click();
    await expect(clips.nth(i).getByRole("button", { name: "Generate again" })).toBeVisible();
  }
  await expect(step.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await step.getByRole("button", { name: /Looks good/ }).scrollIntoViewIfNeeded();
  await shot("clips-made");

  await step.getByRole("button", { name: /Looks good/ }).click();
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("4. Overlay");
  await expect(step.getByText("To do", { exact: true })).toBeVisible();
  await shot("overlay-to-do");

  await step.getByRole("button", { name: /Looks good/ }).click();
  await expect(step.getByRole("heading", { level: 2 })).toHaveText("5. Finish");
  await expect(pageHeading(page)).toHaveText("What a roof cricket does");
  await expect(page.getByText(/^Finished · Last edited/)).toBeVisible();
  await expect(step.getByRole("button", { name: "Download MP4" })).toBeEnabled();
  await shot("finished");

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await expect(row("What a roof cricket does")).toContainText("Finished");
  await expect(row("What a roof cricket does")).toContainText("just now");
  await shot("reels-list-shows-it-finished");
});
