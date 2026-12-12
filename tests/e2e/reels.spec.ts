// Reels: the list of a client's reels, starting one and typing its words, and deleting one.
import type { Page } from "@playwright/test";

import { newClient } from "../clients";
import { newReel } from "../reels";
import { newTeammate, type Account } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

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
