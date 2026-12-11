// Reels: starting one, the list, deleting one, moving between the steps, leaving a step with unsaved changes, and the
// small player under the steps.
import type { Page } from "@playwright/test";
import { expect, pageHeading, test, toasted } from "./helpers";

const REELS = "/v2/clients/riverside-roofing/reels";

// Slow page loads, from the dev server, not the prototype. A dev server compiles every module on its first page load,
// and each journey's fresh browser fetches them all again. With other journey runs going on the same machine, the
// first load took 10 s to over 30 s and later ones over 5 s. So the reels list is opened once before any
// journey (nothing carries over: each journey's own page starts from the seed), each journey's first wait for its page
// allows 30 s, and a journey has 90 s in all.
test.describe.configure({ timeout: 90_000 });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage({ baseURL: test.info().project.use.baseURL });
  await page.goto(REELS);
  await expect(pageHeading(page)).toBeVisible({ timeout: 110_000 });
  await page.close();
});

/** Opens a page of the prototype and waits up to 30 s for the dev server to draw it (see above). */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(pageHeading(page)).toBeVisible({ timeout: 30_000 });
}

/** The five steps down the left of a reel. */
const stepNav = (page: Page) => page.getByRole("navigation", { name: "Steps" });
/** One step in that list, by its title. */
const stepLink = (page: Page, title: "Words" | "Cover" | "Video" | "Overlay" | "Finish") => stepNav(page).getByRole("button", { name: title });
/** The step that's open, beside the list. */
const stepPanel = (page: Page) => page.getByRole("region", { name: "Reel steps" });
/** The open step's heading: "1. Words". */
const stepHeading = (page: Page) => stepPanel(page).getByRole("heading", { level: 2 });
/** The line under a reel's title: where it is and when it was last edited. */
const whereLine = (page: Page) => pageHeading(page).locator("xpath=following-sibling::*[1]");
/** The small player under the steps. */
const reelSoFar = (page: Page) => page.locator('[aria-label="The reel so far"]');

/**
 * The finished reel's small player has read its three clip files' lengths: 0:26 in all, three 8 s clips and the 2 s end
 * card. Until then it counts the clips' typed lengths (0:17). The files come from the dev server, so this allows 30 s,
 * as a page load does.
 */
async function hailClipsLoaded(page: Page) {
  await expect(reelSoFar(page).getByRole("figure", { name: /^The reel,/ })).toHaveAccessibleName(/ of 0:26$/, { timeout: 30_000 });
}

test("A teammate starts a new reel and types its title, hook and post caption", async ({ page, shot }) => {
  await open(page, REELS);
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(4);
  await shot("reels-list");

  await page.getByRole("button", { name: "New reel" }).click();
  await expect(page).toHaveURL(/\/reels\/reel-/);
  await expect(pageHeading(page)).toHaveText("Untitled reel");
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(stepPanel(page).getByText("To do", { exact: true })).toBeVisible();
  await expect(stepPanel(page).getByRole("button", { name: /Looks good/ })).toBeDisabled();
  // The fields are Title, Hook and Post caption, but what's missing is still named the old way.
  await expect(stepPanel(page).getByText("Needs the topic, hook and caption.")).toBeVisible();
  await shot("new-reel-words");

  const panel = stepPanel(page);
  await panel.getByRole("textbox", { name: "Title" }).fill("Ice dams and how to stop them");
  await panel.getByRole("textbox", { name: "Hook" }).fill("Icicles look pretty. Your roof disagrees.");
  await panel.getByRole("textbox", { name: "Post caption" }).fill("Ice dams push water under your shingles. Riverside Roofing checks your attic and gutters for free in Springfield. #RoofRepair");
  await expect(pageHeading(page)).toHaveText("Ice dams and how to stop them");
  await expect(panel.getByText("41 characters")).toBeVisible();
  await expect(panel.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  await shot("words-typed");

  await panel.getByRole("button", { name: /Looks good/ }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(stepLink(page, "Words")).toHaveAccessibleName(/^Done/);
  await expect(whereLine(page)).toHaveText(/Step 2 of 5: Cover, to do · Last edited just now/);
  await shot("on-to-cover");

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await expect(page).toHaveURL(new RegExp(`${REELS}$`));
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(1)).toHaveText(/Ice dams and how to stop them\s*Step 2 of 5: Cover, to do\s*just now/);
  await shot("new-reel-in-list");
});

test("A teammate sees where each reel is and when it was last edited in the reels list", async ({ page, shot }) => {
  await open(page, REELS);
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Why we photograph your roof before we quote\s*Step 1 of 5: Words, to do\s*5 min ago/,
    /What a roof cricket does\s*Step 2 of 5: Cover, to review\s*12 min ago/,
    /Three signs of hail damage\s*Finished\s*yesterday/,
  ]);
  await shot("reels-list");

  await rows.filter({ hasText: "What a roof cricket does" }).getByRole("link").click();
  await expect(pageHeading(page)).toHaveText("What a roof cricket does");
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to review · Last edited 12 min ago");
  await shot("reel-says-the-same");

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await rows.filter({ hasText: "Why we photograph your roof before we quote" }).getByRole("link").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await stepPanel(page).getByRole("button", { name: /Looks good/ }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited just now");
  await shot("words-accepted");

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await expect(rows).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Why we photograph your roof before we quote\s*Step 2 of 5: Cover, to do\s*just now/,
    /What a roof cricket does\s*Step 2 of 5: Cover, to review\s*12 min ago/,
    /Three signs of hail damage\s*Finished\s*yesterday/,
  ]);
  await shot("list-after-edit");
});

test("A teammate deletes a reel after being asked first", async ({ page, shot }) => {
  await open(page, `${REELS}/reel-cricket`);
  await expect(pageHeading(page)).toHaveText("What a roof cricket does");
  const remove = page.getByRole("button", { name: "Delete reel" });
  await expect(remove).toBeVisible();
  await shot("reel-open");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: /^Delete .What a roof cricket does.\?$/ });
  await expect(ask).toContainText("This deletes the reel and everything made for it");
  await expect(ask).toContainText("You can't undo this.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep reel" }).click();
  await expect(ask).toBeHidden();
  await expect(pageHeading(page)).toHaveText("What a roof cricket does");

  await remove.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete reel" }).click();
  await expect(page).toHaveURL(new RegExp(`${REELS}$`));
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Why we photograph your roof before we quote/,
    /Three signs of hail damage/,
  ]);
  await shot("reel-gone");
});

test("A teammate goes back to a step already done and cannot open one not reached yet", async ({ page, shot }) => {
  await open(page, `${REELS}/reel-cricket`);
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(stepLink(page, "Words")).toHaveAccessibleName(/^Done/);
  for (const [later, after] of [["Video", "Cover"], ["Overlay", "Video"], ["Finish", "Overlay"]] as const) {
    await expect(stepLink(page, later)).toBeDisabled();
    await expect(stepLink(page, later)).toHaveAttribute("title", `Opens after ${after}`);
  }
  await shot("at-cover");

  await stepLink(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(stepLink(page, "Words")).toHaveAttribute("aria-current", "step");
  await expect(stepPanel(page).getByText("Done", { exact: true })).toBeVisible();
  await expect(stepPanel(page).getByRole("textbox", { name: "Title" })).toHaveValue("What a roof cricket does");
  await shot("back-at-words");

  // A greyed step takes no click.
  await stepLink(page, "Video").click({ force: true });
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(stepLink(page, "Video")).not.toHaveAttribute("aria-current", "step");

  await stepPanel(page).getByRole("button", { name: "Next" }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(stepLink(page, "Cover")).toHaveAttribute("aria-current", "step");
  await shot("forward-to-cover");
});

test("A teammate leaving a step with unsaved changes is asked to stay, undo or save", async ({ page, shot }) => {
  await open(page, `${REELS}/reel-hail`);
  await expect(stepHeading(page)).toHaveText("5. Finish");
  await stepLink(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await hailClipsLoaded(page);
  const panel = stepPanel(page);
  const title = panel.getByRole("textbox", { name: "Title" });
  await title.fill("Three signs of hail damage on your roof");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await shot("title-changed");

  await stepLink(page, "Cover").click();
  const ask = page.getByRole("alertdialog", { name: "Unsaved changes in Words" });
  await expect(ask).toContainText("Save them before you go, or undo them to put this step back to how it was.");
  await expect(ask.getByRole("button")).toHaveText(["Stay here", "Undo changes and go", "Save and go"]);
  await shot("asked-before-leaving");

  await ask.getByRole("button", { name: "Stay here" }).click();
  await expect(ask).toBeHidden();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(title).toHaveValue("Three signs of hail damage on your roof");
  await shot("stayed-with-changes");

  await stepLink(page, "Cover").click();
  await ask.getByRole("button", { name: "Undo changes and go" }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(pageHeading(page)).toHaveText("Three signs of hail damage");
  await shot("undone-and-on-cover");

  await stepLink(page, "Words").click();
  await expect(title).toHaveValue("Three signs of hail damage");
  await title.fill("Three signs of hail damage on your roof");
  await stepLink(page, "Cover").click();
  await ask.getByRole("button", { name: "Save and go" }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(pageHeading(page)).toHaveText("Three signs of hail damage on your roof");
  await expect(stepLink(page, "Words")).toHaveAccessibleName(/^Done/);
  await shot("saved-and-on-cover");
});

// Redo comes only with the step's own Undo changes button. Undo changes and go, when leaving, offers no Redo.
test("A teammate undoes a step's changes with Undo changes and brings them back with Redo", async ({ page, shot }) => {
  await open(page, `${REELS}/reel-hail`);
  await stepLink(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await hailClipsLoaded(page);
  const panel = stepPanel(page);
  const hook = panel.getByRole("textbox", { name: "Hook" });
  await expect(hook).toHaveValue("Does your roof have this?");
  await hook.fill("Is hail hiding on your roof?");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await shot("hook-changed");

  await panel.getByRole("button", { name: "Undo changes" }).click();
  await toasted(page, "Changes to Words undone");
  await expect(hook).toHaveValue("Does your roof have this?");
  await expect(panel.getByText("Unsaved changes")).toBeHidden();
  // The toast goes after 4 s unless the pointer is on it, so a person reaching for Redo keeps it there.
  const redo = page.locator("[data-sonner-toast]").getByRole("button", { name: "Redo" });
  await redo.hover();
  await shot("undone-with-redo");

  await redo.click();
  await expect(hook).toHaveValue("Is hail hiding on your roof?");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await shot("brought-back");
});

test("A teammate plays the reel so far from the small player under the steps", async ({ page, shot }) => {
  await open(page, `${REELS}/reel-hail`);
  await stepLink(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  const soFar = reelSoFar(page);
  await expect(soFar).toContainText("Clips with the overlay on top");
  await hailClipsLoaded(page);
  const picture = soFar.getByRole("figure", { name: /^The reel,/ });
  await expect(picture).toHaveAccessibleName("The reel, 0:00 of 0:26");
  await shot("small-player");

  await soFar.getByRole("button", { name: "Play" }).click();
  await expect(picture).toHaveAccessibleName(/^The reel, 0:0[1-9] of 0:26$/);
  await expect(soFar.getByRole("button", { name: "Pause" })).toBeVisible();
  await shot("playing");

  await soFar.getByRole("button", { name: "Pause" }).click();
  await expect(soFar.getByRole("button", { name: "Play" })).toBeVisible();
  // Drags along the strip under the picture, from the start to the end card.
  const strip = soFar.getByRole("slider", { name: "Where in the reel" });
  const box = await strip.boundingBox();
  if (!box) throw new Error("The strip under the small player isn't on screen");
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.97, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(strip).toHaveAttribute("aria-valuetext", /end card$/);
  await expect(soFar.getByRole("figure", { name: "End card, end card" })).toBeVisible();
  await shot("dragged-to-end-card");

  await soFar.getByRole("button", { name: "Play" }).click();
  await expect(soFar.getByRole("button", { name: "Play again from the start" })).toBeVisible();
  await expect(picture).toHaveAccessibleName("The reel, 0:26 of 0:26");
  await shot("played-to-the-end");
});
