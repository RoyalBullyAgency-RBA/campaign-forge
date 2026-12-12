// Reels: the list of a client's reels, starting one and typing its words, deleting one, moving
// between its steps, being asked before leaving a step with unsaved changes, and a save refused
// because a teammate saved that step first.
import type { Page } from "@playwright/test";

import { newClient } from "../clients";
import { newReel, wordsSavedBy } from "../reels";
import { newTeammate, type Account } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn, toasted } from "./steps";

/** The five steps down the left of a reel. */
const stepNav = (page: Page) => page.getByRole("navigation", { name: "Steps" });
/** One step in that list, by its title. */
const stepButton = (page: Page, title: string) =>
  stepNav(page).getByRole("button", { name: new RegExp(`${title}$`) });
/** The step that's open, beside the list. */
const stepPanel = (page: Page) => page.getByRole("region", { name: "Reel steps" });
/** The open step's heading: "1. Words". */
const stepHeading = (page: Page) => stepPanel(page).getByRole("heading", { level: 2 });
/** The line under a reel's title: where it is and when it was last edited. */
const whereLine = (page: Page) => pageHeading(page).locator("xpath=following-sibling::*[1]");
/** The reels list's rows, its header first. */
const rows = (page: Page) => page.getByRole("table").getByRole("row");

const CRICKET = {
  title: "What a roof cricket does",
  hook: "That little peak behind your chimney? It has a job.",
  caption: "A cricket sends water around your chimney instead of into your attic.",
};

const HAIL = {
  title: "Three signs of hail damage",
  hook: "Hail leaves marks you can't see from the street.",
  caption: "Dented vents, bruised shingles and granules in the gutter. We check for free.",
};

/** Riverside Roofing, with a reel whose words were saved on Dec 5 and is on to its cover. */
async function riverside(owner: Account): Promise<string> {
  const client = await newClient(owner, "Riverside Roofing", {
    businessName: "Riverside Roofing",
    phone: "(555) 010-0144",
  });
  await newReel(owner, client, {
    at: new Date("2026-12-05T14:00:00Z"),
    words: { words: CRICKET, savedAt: new Date("2026-12-05T15:00:00Z") },
  });
  return client;
}

test("A teammate starts a new reel and types its title, hook and post caption", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const client = await riverside(owner);
  await page.goto(`/clients/${client}/profile`);
  await signIn(page, owner);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Reels", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels$`));
  await expect(page.getByRole("heading", { level: 2, name: "Reels" })).toBeVisible();
  await expect(rows(page)).toHaveCount(2);
  await shot("reels-list");

  await page.getByRole("button", { name: "New reel" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels/[0-9a-f-]{36}$`));
  await expect(pageHeading(page)).toHaveText("Untitled reel");
  await expect(whereLine(page)).toHaveText("Step 1 of 5: Words, to do · Last edited just now");
  const panel = stepPanel(page);
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(panel.getByText("To do", { exact: true })).toBeVisible();
  await expect(stepButton(page, "Cover")).toBeDisabled();
  await expect(panel.getByRole("button", { name: /Looks good/ })).toBeDisabled();
  await expect(panel.getByText("Needs the title, hook and post caption.")).toBeVisible();
  await shot("new-reel-words");

  // Typed and typed back is no change.
  await panel.getByRole("textbox", { name: "Hook" }).fill("Icicles");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await panel.getByRole("textbox", { name: "Hook" }).fill("");
  await expect(panel.getByText("Unsaved changes")).toBeHidden();

  await panel.getByRole("textbox", { name: "Title" }).fill("Ice dams and how to stop them");
  await panel
    .getByRole("textbox", { name: "Hook" })
    .fill("Icicles look pretty. Your roof disagrees.");
  await panel
    .getByRole("textbox", { name: "Post caption" })
    .fill(
      "Ice dams push water under your shingles. Riverside Roofing checks your attic and gutters for free in Springfield. #RoofRepair",
    );
  await expect(panel.getByText("41 characters")).toBeVisible();
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await expect(panel.getByRole("button", { name: /Looks good/ })).toBeEnabled();
  // A draft is seen only inside its step: the reel's title and where it is are what was saved.
  await expect(pageHeading(page)).toHaveText("Untitled reel");
  await expect(whereLine(page)).toHaveText("Step 1 of 5: Words, to do · Last edited just now");
  await shot("words-typed");

  await panel.getByRole("button", { name: /Looks good/ }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(pageHeading(page)).toHaveText("Ice dams and how to stop them");
  await expect(stepButton(page, "Words")).toHaveAccessibleName(/^Done/);
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited just now");
  await shot("on-to-cover");

  // Back on Words, its words are the ones saved.
  await stepButton(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(panel.getByRole("textbox", { name: "Title" })).toHaveValue(
    "Ice dams and how to stop them",
  );
  await expect(panel.getByText("Unsaved changes")).toBeHidden();
  await expect(panel.getByRole("button", { name: "Next" })).toBeEnabled();

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels$`));
  await expect(rows(page)).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Ice dams and how to stop them\s*Step 2 of 5: Cover, to do\s*just now/,
    /What a roof cricket does\s*Step 2 of 5: Cover, to do\s*Dec 5, 2026/,
  ]);
  await shot("new-reel-in-list");
});

test("A teammate sees where each reel is and when it was last edited in the reels list", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const client = await riverside(owner);
  await newReel(owner, client, { at: new Date("2026-12-08T10:00:00Z") });
  await page.goto(`/clients/${client}/reels`);
  await signIn(page, owner);
  await expect(rows(page)).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Untitled reel\s*Step 1 of 5: Words, to do\s*Dec 8, 2026/,
    /What a roof cricket does\s*Step 2 of 5: Cover, to do\s*Dec 5, 2026/,
  ]);
  await shot("reels-list");

  await rows(page).filter({ hasText: CRICKET.title }).getByRole("link").click();
  await expect(pageHeading(page)).toHaveText(CRICKET.title);
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited Dec 5, 2026");
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await shot("reel-says-the-same");

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await rows(page).filter({ hasText: "Untitled reel" }).getByRole("link").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  const panel = stepPanel(page);
  await panel
    .getByRole("textbox", { name: "Title" })
    .fill("Why we photograph your roof before we quote");
  await panel.getByRole("textbox", { name: "Hook" }).fill("We don't quote a roof we haven't seen.");
  await panel
    .getByRole("textbox", { name: "Post caption" })
    .fill("Every quote starts with photos of your roof, so you see what we see. #RoofQuote");
  await panel.getByRole("button", { name: /Looks good/ }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited just now");
  await shot("words-accepted");

  await page.getByRole("link", { name: "Riverside Roofing reels" }).click();
  await expect(rows(page)).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Why we photograph your roof before we quote\s*Step 2 of 5: Cover, to do\s*just now/,
    /What a roof cricket does\s*Step 2 of 5: Cover, to do\s*Dec 5, 2026/,
  ]);
  await shot("list-after-edit");
});

test("A teammate deletes a reel after being asked first", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  const client = await riverside(owner);
  await newReel(owner, client, {
    at: new Date("2026-12-03T09:00:00Z"),
    words: { words: HAIL, savedAt: new Date("2026-12-03T09:30:00Z") },
  });
  await page.goto(`/clients/${client}/reels`);
  await signIn(page, owner);
  await rows(page).filter({ hasText: CRICKET.title }).getByRole("link").click();
  await expect(pageHeading(page)).toHaveText(CRICKET.title);
  const remove = page.getByRole("button", { name: "Delete reel" });
  await expect(remove).toBeVisible();
  await shot("reel-open");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: `Delete "${CRICKET.title}"?` });
  await expect(ask).toContainText("This deletes the reel and everything made for it");
  await expect(ask).toContainText("You can't undo this.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep reel" }).click();
  await expect(ask).toBeHidden();
  await expect(pageHeading(page)).toHaveText(CRICKET.title);

  await remove.click();
  await ask.getByRole("button", { name: "Delete reel" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels$`));
  await expect(rows(page)).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /Three signs of hail damage\s*Step 2 of 5: Cover, to do\s*Dec 3, 2026/,
  ]);
  await shot("reel-gone");
});

/** Opens Riverside's cricket reel, on to its cover, as the owner who started it. */
async function openCricket(page: Page): Promise<string> {
  const owner = await newTeammate("Stefan", "owner");
  const client = await riverside(owner);
  await page.goto(`/clients/${client}/reels`);
  await signIn(page, owner);
  await rows(page).filter({ hasText: CRICKET.title }).getByRole("link").click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  return client;
}

/** The box that asks before a step with unsaved changes is left. */
const leaving = (page: Page) => page.getByRole("alertdialog", { name: "Unsaved changes in Words" });

test("A teammate goes back to a step already done and cannot open one not reached yet", async ({
  page,
  shot,
}) => {
  const client = await openCricket(page);
  await expect(stepButton(page, "Words")).toHaveAccessibleName(/^Done/);
  await expect(stepButton(page, "Cover")).toHaveAttribute("aria-current", "step");
  for (const [later, after] of [
    ["Video", "Cover"],
    ["Overlay", "Video"],
    ["Finish", "Overlay"],
  ] as const) {
    await expect(stepButton(page, later)).toBeDisabled();
    await expect(stepButton(page, later)).toHaveAttribute("title", `Opens after ${after}`);
  }
  await shot("at-cover");

  await stepButton(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(stepButton(page, "Words")).toHaveAttribute("aria-current", "step");
  const panel = stepPanel(page);
  await expect(panel.getByText("Done", { exact: true })).toBeVisible();
  await expect(panel.getByRole("textbox", { name: "Title" })).toHaveValue(CRICKET.title);
  await shot("back-at-words");

  // A greyed step takes no click.
  await stepButton(page, "Video").click({ force: true });
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(stepButton(page, "Video")).not.toHaveAttribute("aria-current", "step");

  await panel.getByRole("button", { name: "Next" }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(stepButton(page, "Cover")).toHaveAttribute("aria-current", "step");
  await shot("forward-to-cover");

  // Nor does its address open it: the reel opens where it is.
  const reel = new URL(page.url()).pathname;
  await page.goto(`${reel}?step=video`);
  await expect(pageHeading(page)).toHaveText(CRICKET.title);
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(stepButton(page, "Video")).toBeDisabled();
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels/`));
});

test("A teammate leaving a step with unsaved changes is asked to stay, undo or save", async ({
  page,
  shot,
}) => {
  await openCricket(page);
  await stepButton(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  const panel = stepPanel(page);
  const title = panel.getByRole("textbox", { name: "Title" });
  await title.fill("What a roof cricket does for your chimney");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await shot("title-changed");

  await stepButton(page, "Cover").click();
  const ask = leaving(page);
  await expect(ask).toContainText(
    "Save them before you go, or undo them to put this step back to how it was.",
  );
  await expect(ask.getByRole("button")).toHaveText([
    "Stay here",
    "Undo changes and go",
    "Save and go",
  ]);
  await shot("asked-before-leaving");

  await ask.getByRole("button", { name: "Stay here" }).click();
  await expect(ask).toBeHidden();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await expect(title).toHaveValue("What a roof cricket does for your chimney");
  await shot("stayed-with-changes");

  await stepButton(page, "Cover").click();
  await ask.getByRole("button", { name: "Undo changes and go" }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(pageHeading(page)).toHaveText(CRICKET.title);
  await shot("undone-and-on-cover");

  await stepButton(page, "Words").click();
  await expect(title).toHaveValue(CRICKET.title);
  await expect(panel.getByText("Unsaved changes")).toBeHidden();
  await title.fill("What a roof cricket does for your chimney");
  await stepButton(page, "Cover").click();
  await ask.getByRole("button", { name: "Save and go" }).click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await expect(pageHeading(page)).toHaveText("What a roof cricket does for your chimney");
  await expect(stepButton(page, "Words")).toHaveAccessibleName(/^Done/);
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited just now");
  await shot("saved-and-on-cover");
});

test("A teammate leaving a reel by the sidebar with unsaved changes is asked to stay, undo or save", async ({
  page,
  shot,
}) => {
  const client = await openCricket(page);
  const reel = new URL(page.url()).pathname;
  await stepButton(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  const title = stepPanel(page).getByRole("textbox", { name: "Title" });
  await title.fill("What a roof cricket does for your chimney");
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  // A draft is seen only inside its own step: the reel's title above still says what was saved.
  await expect(pageHeading(page)).toHaveText(CRICKET.title);
  await shot("title-changed");

  const sidebar = page.getByRole("navigation", { name: "Main" });
  await sidebar.getByRole("link", { name: "Profile", exact: true }).click();
  const ask = leaving(page);
  await expect(ask.getByRole("button")).toHaveText([
    "Stay here",
    "Undo changes and go",
    "Save and go",
  ]);
  await shot("asked-before-leaving");

  await ask.getByRole("button", { name: "Stay here" }).click();
  await expect(ask).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${reel}\\?step=words$`));
  await expect(title).toHaveValue("What a roof cricket does for your chimney");

  await sidebar.getByRole("link", { name: "Reels", exact: true }).click();
  await ask.getByRole("button", { name: "Save and go" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels$`));
  await expect(rows(page)).toHaveText([
    /Reel\s*Where it is\s*Last edited/,
    /What a roof cricket does for your chimney\s*Step 2 of 5: Cover, to do\s*just now/,
  ]);
  await shot("saved-and-on-the-reels-list");
});

// Redo comes only with the step's own Undo changes button. Undo changes and go, when leaving,
// offers no Redo.
test("A teammate undoes a step's changes with Undo changes and brings them back with Redo", async ({
  page,
  shot,
}) => {
  await openCricket(page);
  await stepButton(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  const panel = stepPanel(page);
  const hook = panel.getByRole("textbox", { name: "Hook" });
  const caption = panel.getByRole("textbox", { name: "Post caption" });
  await expect(hook).toHaveValue(CRICKET.hook);
  await hook.fill("Is your chimney sending water into your attic?");
  await caption.fill("A cricket sends water around your chimney. #RoofRepair");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await shot("hook-changed");

  await panel.getByRole("button", { name: "Undo changes" }).click();
  await toasted(page, "Changes to Words undone");
  await expect(hook).toHaveValue(CRICKET.hook);
  await expect(caption).toHaveValue(CRICKET.caption);
  await expect(panel.getByText("Unsaved changes")).toBeHidden();
  // A person reaching for Redo has the pointer on the toast, which keeps it there.
  const redo = page.locator("[data-sonner-toast]").getByRole("button", { name: "Redo" });
  await redo.hover();
  await shot("undone-with-redo");

  await redo.click();
  await expect(hook).toHaveValue("Is your chimney sending water into your attic?");
  await expect(caption).toHaveValue("A cricket sends water around your chimney. #RoofRepair");
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  // Redo put back Words' own values, and nothing else: the reel is as it was saved.
  await expect(pageHeading(page)).toHaveText(CRICKET.title);
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited Dec 5, 2026");
  await shot("brought-back");
});

test("A teammate saving a step a teammate saved first is told who and when, opens theirs and puts their own back on top", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const dana = await newTeammate("Dana Whitfield", "member");
  const client = await newClient(owner, "Riverside Roofing", {
    businessName: "Riverside Roofing",
    phone: "(555) 010-0144",
  });
  const reel = await newReel(owner, client, {
    at: new Date("2026-12-05T14:00:00Z"),
    words: { words: CRICKET, savedAt: new Date("2026-12-05T15:00:00Z") },
  });
  await page.goto(`/clients/${client}/reels/${reel}?step=words`);
  await signIn(page, owner);
  await expect(stepHeading(page)).toHaveText("1. Words");
  const panel = stepPanel(page);
  const hook = panel.getByRole("textbox", { name: "Hook" });
  const caption = panel.getByRole("textbox", { name: "Post caption" });
  const mine = "Is your chimney sending water into your attic?";
  await hook.fill(mine);
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  // Dana saves the same step from her own browser while this one is still open.
  const danas = {
    title: CRICKET.title,
    hook: "Your chimney needs a roof of its own.",
    caption: "A cricket is a little roof behind your chimney. Ask us to check yours. #RoofRepair",
  };
  await wordsSavedBy(dana, reel, danas, new Date("2026-12-06T09:30:00Z"));
  await shot("hook-changed");

  await panel.getByRole("button", { name: "Save", exact: true }).click();
  const refused = page.getByRole("alertdialog", {
    name: "Dana Whitfield saved Words at Dec 6, 2026, 9:30 AM. Yours wasn't saved.",
  });
  await expect(refused.getByRole("button")).toHaveText(["Keep looking at mine", "Open Dana's"]);
  await shot("save-refused");

  await refused.getByRole("button", { name: "Keep looking at mine" }).click();
  await expect(refused).toBeHidden();
  const banner = panel.getByRole("status");
  await expect(banner).toContainText(
    "Dana Whitfield saved Words at Dec 6, 2026, 9:30 AM. Yours wasn't saved. You're looking at your own copy.",
  );
  await expect(banner.getByRole("button", { name: "Open Dana's" })).toBeVisible();
  await expect(hook).toHaveValue(mine);
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await shot("still-on-my-copy");

  // Saving again before theirs is opened is refused again: a save goes only on top of what was opened.
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await refused.getByRole("button", { name: "Open Dana's" }).click();
  await expect(refused).toBeHidden();
  await toasted(page, "Showing Words as Dana saved it");
  await expect(banner).toBeHidden();
  await expect(hook).toHaveValue(danas.hook);
  await expect(caption).toHaveValue(danas.caption);
  await expect(panel.getByText("Unsaved changes")).toBeHidden();
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited Dec 6, 2026");
  // A person reaching for the toast's button has the pointer on the toast, which keeps it there.
  const putBack = page
    .locator("[data-sonner-toast]")
    .getByRole("button", { name: "Put mine back on top" });
  await putBack.hover();
  await shot("theirs-open");

  await putBack.click();
  // Mine comes back whole, never mixed with theirs: the caption is the one I had.
  await expect(hook).toHaveValue(mine);
  await expect(caption).toHaveValue(CRICKET.caption);
  await expect(panel.getByText("Unsaved changes")).toBeVisible();
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByText("Unsaved changes")).toBeHidden();
  await expect(refused).toBeHidden();
  await expect(hook).toHaveValue(mine);
  await expect(whereLine(page)).toHaveText("Step 2 of 5: Cover, to do · Last edited just now");
  await shot("mine-saved-on-top");
});
