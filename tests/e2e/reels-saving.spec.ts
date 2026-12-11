// Saving a reel's step, from the rules agreed on 11 Dec: a step is saved or a draft, you're asked wherever you leave a
// draft from, and the first save wins. A save on top of a teammate's later save is refused, says who saved and when,
// and lets you open theirs and then put yours back on top. Each journey starts from the seed on its own page load.
import { expect, pageHeading, test, toasted } from "./helpers";
import { teammateSavesFirst } from "./reels-cases.helpers";

const HAIL = "/v2/clients/riverside-roofing/reels/reel-hail";

// The first journey in a run also waits for the dev server to compile the app on its first page load.
test.describe.configure({ timeout: 90_000 });

test.beforeAll(async ({ browser }, info) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await page.goto(new URL(HAIL, info.project.use.baseURL).href, { timeout: 110_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 110_000 });
  await page.close();
});

const steps = (page: import("@playwright/test").Page) => page.getByRole("navigation", { name: "Steps" });

test("A teammate saving a step a teammate saved first is told who and when, opens theirs and puts their own back on top", async ({ page, shot }) => {
  await page.goto(HAIL);
  await steps(page).getByRole("button", { name: /Words/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "1. Words" })).toBeVisible();
  const hook = page.getByRole("textbox", { name: "Hook" });
  await expect(hook).toHaveValue("Does your roof have this?");
  await hook.fill("Hail dents you can't see from the ground");
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  await teammateSavesFirst(page);
  await shot("hook-changed");

  await page.getByRole("button", { name: "Save", exact: true }).click();
  const refused = page.getByRole("alertdialog", { name: /^Priya Nair saved Words at \d{1,2}:\d\d\s?[ap]m\. Yours wasn't saved\.$/ });
  await expect(refused).toBeVisible();
  await expect(refused.getByRole("button")).toHaveText(["Keep looking at mine", "Open Priya's"]);
  await shot("save-refused");

  await refused.getByRole("button", { name: "Keep looking at mine" }).click();
  await expect(refused).toBeHidden();
  await expect(page.getByText(/^Priya Nair saved Words at .+\. Yours wasn't saved\. You're looking at your own copy\.$/)).toBeVisible();
  await expect(hook).toHaveValue("Hail dents you can't see from the ground");
  await shot("still-on-my-copy");

  // Saving again while theirs is unopened is refused again.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(refused).toBeVisible();
  await refused.getByRole("button", { name: "Open Priya's" }).click();
  await expect(refused).toBeHidden();
  await toasted(page, "Showing Words as Priya saved it");
  await expect(page.getByText(/You're looking at your own copy/)).toBeHidden();
  await expect(hook).toHaveValue("Does your roof have this?");
  const putBack = page.locator("[data-sonner-toast]").getByRole("button", { name: "Put mine back on top" });
  await putBack.hover();
  await shot("theirs-open");

  await putBack.click();
  await expect(hook).toHaveValue("Hail dents you can't see from the ground");
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeHidden();
  await expect(refused).toBeHidden();
  await expect(steps(page).getByRole("button", { name: /Words/ })).toHaveAccessibleName(/^Done/);
  await shot("mine-saved-on-top");
});

test("A teammate leaving a reel by the sidebar with unsaved changes is asked to stay, undo or save", async ({ page, shot }) => {
  await page.goto(HAIL);
  await steps(page).getByRole("button", { name: /Words/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "1. Words" })).toBeVisible();
  const title = page.getByRole("textbox", { name: "Title" });
  await title.fill("Three signs of hail damage on your roof");
  await expect(page.getByText("Unsaved changes", { exact: true })).toBeVisible();
  // A draft is seen only inside its own step: the reel's title above still says what was saved.
  await expect(pageHeading(page)).toHaveText("Three signs of hail damage");
  await shot("title-changed");

  const sidebar = page.getByRole("navigation", { name: "Main" });
  await sidebar.getByRole("link", { name: "Profile" }).click();
  const ask = page.getByRole("alertdialog", { name: "Unsaved changes in Words" });
  await expect(ask.getByRole("button")).toHaveText(["Stay here", "Undo changes and go", "Save and go"]);
  await shot("asked-before-leaving");

  await ask.getByRole("button", { name: "Stay here" }).click();
  await expect(ask).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`${HAIL}$`));
  await expect(title).toHaveValue("Three signs of hail damage on your roof");

  await sidebar.getByRole("link", { name: "Reels" }).click();
  await ask.getByRole("button", { name: "Save and go" }).click();
  await expect(page).toHaveURL(/\/reels$/);
  await expect(page.getByRole("table").getByRole("row").filter({ hasText: "Three signs of hail damage on your roof" })).toContainText("just now");
  await shot("saved-and-on-the-reels-list");
});
