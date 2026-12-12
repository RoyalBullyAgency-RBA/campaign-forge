// Review of #287: deleting a reel while a step holds unsaved changes.
import type { Page } from "@playwright/test";

import { newClient } from "../clients";
import { newReel } from "../reels";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

const stepNav = (page: Page) => page.getByRole("navigation", { name: "Steps" });
const stepButton = (page: Page, title: string) =>
  stepNav(page).getByRole("button", { name: new RegExp(`${title}$`) });
const stepPanel = (page: Page) => page.getByRole("region", { name: "Reel steps" });
const stepHeading = (page: Page) => stepPanel(page).getByRole("heading", { level: 2 });
const rows = (page: Page) => page.getByRole("table").getByRole("row");

test("A teammate deletes a reel with unsaved changes and lands on the reels list", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const client = await newClient(owner, "Riverside Roofing", {
    businessName: "Riverside Roofing",
    phone: "(555) 010-0144",
  });
  await newReel(owner, client, {
    at: new Date("2026-12-05T14:00:00Z"),
    words: {
      words: {
        title: "What a roof cricket does",
        hook: "That little peak behind your chimney? It has a job.",
        caption: "A cricket sends water around your chimney instead of into your attic.",
      },
      savedAt: new Date("2026-12-05T15:00:00Z"),
    },
  });
  await page.goto(`/clients/${client}/reels`);
  await signIn(page, owner);
  await rows(page).filter({ hasText: "What a roof cricket does" }).getByRole("link").click();
  await expect(stepHeading(page)).toHaveText("2. Cover");
  await stepButton(page, "Words").click();
  await expect(stepHeading(page)).toHaveText("1. Words");
  await stepPanel(page)
    .getByRole("textbox", { name: "Title" })
    .fill("What a roof cricket does for your chimney");
  await expect(stepPanel(page).getByText("Unsaved changes")).toBeVisible();
  await shot("title-changed");

  await page.getByRole("button", { name: "Delete reel" }).click();
  const ask = page.getByRole("alertdialog", { name: 'Delete "What a roof cricket does"?' });
  await ask.getByRole("button", { name: "Delete reel" }).click();
  // The reel is gone: nothing is left to save, so nothing asks about it.
  await expect(page).toHaveURL(new RegExp(`/clients/${client}/reels$`));
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(pageHeading(page)).not.toHaveText("What a roof cricket does");
  await shot("reel-gone");
});
