import type { Page } from "@playwright/test";
import { expect, STAFF, test } from "./fake-backend";
import { ACORN, failStorage, leaveDialog, seedClients, sidebar, switcher, switcherOptions } from "./helpers";

test.use({ signedIn: true });

const typed = (page: Page) => page.getByLabel("Stage company name");

// Dashboard, then Clients, then a form with unsaved typing.
test.beforeEach(async ({ page }) => {
  await seedClients(page, [ACORN]);
  await page.goto("/v2");
  await sidebar(page).getByRole("link", { name: "Clients" }).click();
  await page.getByRole("link", { name: "Add client" }).first().click();
  await typed(page).fill("Cedar Landscaping");
});

async function expectAsked(page: Page) {
  await expect(leaveDialog(page)).toBeVisible();
  await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(page).toHaveURL(/\/v2\/clients\/new$/);
  await expect(typed(page)).toHaveValue("Cedar Landscaping");
}

const leave = (page: Page) => leaveDialog(page).getByRole("button", { name: "Leave" }).click();

test("a sidebar link asks first, and leaves when told to", async ({ page }) => {
  const dashboard = sidebar(page).getByRole("link", { name: "Dashboard" });
  await dashboard.click();
  await expectAsked(page);

  await dashboard.click();
  await leave(page);
  await expect(page).toHaveURL(/\/v2$/);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();

  // Nothing is unsaved any more.
  await sidebar(page).getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/account$/);
});

test("the switcher asks first", async ({ page }) => {
  const choose = async () => {
    await switcher(page).click();
    await switcherOptions(page).filter({ hasText: "Acorn" }).click();
  };
  await choose();
  await expectAsked(page);
  await choose();
  await leave(page);
  await expect(page).toHaveURL(/\/v2\/clients\/acorn$/);
});

test("a screen that moves on by itself asks first", async ({ page }) => {
  await page.getByRole("button", { name: "Cancel" }).click();
  await expectAsked(page);
  await page.getByRole("button", { name: "Cancel" }).click();
  await leave(page);
  await expect(page).toHaveURL(/\/v2\/clients$/);
});

test("signing out asks first", async ({ page }) => {
  const signOut = async () => {
    await page.getByRole("button", { name: `Account: ${STAFF.name}` }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
  };
  await signOut();
  await expectAsked(page);
  await signOut();
  await leave(page);
  await expect(page).toHaveURL(/\/login$/);
});

test("the back button asks first", async ({ page }) => {
  await page.goBack();
  await expectAsked(page);
  // Asked again, and again while the question is open.
  await page.goBack();
  await expect(leaveDialog(page)).toBeVisible();
  await page.goBack();
  await expectAsked(page);

  await page.goBack();
  await leave(page);
  await expect(page).toHaveURL(/\/v2\/clients$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/v2$/);
});

test("the forward button asks first", async ({ page }) => {
  // On to the dashboard and back, so there's a page ahead of the form.
  await sidebar(page).getByRole("link", { name: "Dashboard" }).click();
  await leave(page);
  await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await page.goBack();
  await typed(page).fill("Cedar Landscaping");

  await page.goForward();
  await expectAsked(page);
  await page.goForward();
  await leave(page);
  await expect(page).toHaveURL(/\/v2$/);
});

test("back over several pages asks, and lands where it was headed", async ({ page }) => {
  await page.evaluate(() => history.go(-2));
  await expectAsked(page);
  await page.evaluate(() => history.go(-2));
  await leave(page);
  await expect(page).toHaveURL(/\/v2$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/v2\/clients$/);
});

test("back still asks after a reload", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.reload();
  await typed(page).fill("Cedar Landscaping");
  await page.goBack();
  await expectAsked(page);
});

test("reloading and closing ask first, in the browser's own words", async ({ page }) => {
  const asked: string[] = [];
  page.on("dialog", async (dialog) => {
    asked.push(dialog.type());
    await dialog.dismiss();
  });
  await page.reload({ timeout: 3000 }).catch(() => {});
  await expect.poll(() => asked).toEqual(["beforeunload"]);
  await expect(typed(page)).toHaveValue("Cedar Landscaping");

  await page.close({ runBeforeUnload: true });
  await expect.poll(() => asked).toEqual(["beforeunload", "beforeunload"]);
  expect(page.isClosed()).toBe(false);
});

test("a new tab doesn't ask, and the form stays", async ({ page, context }) => {
  const opened = context.waitForEvent("page");
  await sidebar(page).getByRole("link", { name: "Dashboard" }).click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  await expect(leaveDialog(page)).toBeHidden();
  await expect(typed(page)).toHaveValue("Cedar Landscaping");
});

test("typing undone doesn't ask", async ({ page }) => {
  await typed(page).fill("");
  await page.goBack();
  await expect(page).toHaveURL(/\/v2\/clients$/);
});

test("saving moves on without asking, and the client survives a reload", async ({ page }) => {
  await page.getByRole("button", { name: "Save client" }).click();
  await expect(page).toHaveURL(/\/v2\/clients\/[^/]+\/details$/);
  await expect(leaveDialog(page)).toBeHidden();
  await page.reload();
  await expect(switcher(page)).toHaveText("Cedar Landscaping");
});

for (const why of ["broken", "full"] as const) {
  test(`a failed save (${why}) says why, keeps the typing, and still asks`, async ({ page }) => {
    await failStorage(page, "save", why);
    await page.getByRole("button", { name: "Save client" }).click();
    await expect(page.getByRole("alert")).toContainText(
      why === "full" ? "no room left" : "couldn't save the client",
    );
    await expect(typed(page)).toHaveValue("Cedar Landscaping");
    await sidebar(page).getByRole("link", { name: "Dashboard" }).click();
    await expectAsked(page);
  });
}
