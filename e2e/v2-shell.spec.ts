import { expect, STAFF, test } from "./fake-backend";
import {
  ACORN,
  BIRCH,
  expectNoSidewaysScroll,
  failStorage,
  allowStorage,
  PHONE,
  screenshots,
  seedClients,
  sidebar,
  switcher,
  switcherOptions,
} from "./helpers";

const ADDRESSES = [
  "/v2",
  "/v2/clients",
  "/v2/clients/new",
  "/v2/clients/acorn",
  "/v2/clients/acorn/details?tab=owner",
  "/v2/clients/acorn/details/edit?tab=owner",
  "/v2/settings",
  "/v2/settings/account",
  "/v2/settings/people",
  "/v2/settings/api-keys",
  "/v2/nowhere",
];

test.describe("signed out", () => {
  for (const address of ADDRESSES) {
    test(`${address} goes to sign-in`, async ({ page }) => {
      await page.goto(address);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
    });
  }
});

test.describe("signed in", () => {
  test.use({ signedIn: true });

  test.beforeEach(async ({ page }) => {
    await seedClients(page, [BIRCH, ACORN]);
  });

  test("the sidebar follows the switcher", async ({ page }) => {
    await page.goto("/v2");
    await expect(page.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
    await expect(sidebar(page).getByRole("link")).toHaveText(["Dashboard", "Clients", "Settings"]);
    await expect(switcher(page)).toHaveText("Agency");

    await switcher(page).click();
    await expect(switcherOptions(page)).toHaveText([/^Agency/, "Acorn Roofing", "Birch Plumbing"]);
    await switcherOptions(page).filter({ hasText: "Acorn" }).click();

    await expect(page).toHaveURL(/\/v2\/clients\/acorn$/);
    await expect(page.getByRole("heading", { level: 1, name: "Acorn Roofing" })).toBeVisible();
    await expect(sidebar(page).getByRole("link")).toHaveText(["Overview", "Details"]);
    await expect(switcher(page)).toHaveText("Acorn Roofing");

    await switcher(page).click();
    await switcherOptions(page).filter({ hasText: "Agency" }).click();
    await expect(page).toHaveURL(/\/v2$/);
    await expect(sidebar(page).getByRole("link")).toHaveText(["Dashboard", "Clients", "Settings"]);
  });

  test("the switcher searches by name and works from the keyboard", async ({ page }) => {
    await page.goto("/v2");
    await switcher(page).focus();
    await page.keyboard.press("Enter");
    const search = page.getByRole("combobox", { name: "Search clients" });
    await expect(search).toBeFocused();

    await search.fill("plumb");
    await expect(switcherOptions(page)).toHaveText(["Birch Plumbing"]);
    await search.fill("sample roofing llc");
    await expect(switcherOptions(page)).toHaveText(["Acorn Roofing"]);
    await search.fill("zzz");
    await expect(page.getByText("No client by that name.")).toBeVisible();

    await search.fill("birch");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/v2\/clients\/birch$/);
  });

  test("addresses can be linked to, and back works", async ({ page }) => {
    await page.goto("/v2/clients/birch/details?tab=owner");
    await expect(switcher(page)).toHaveText("Birch Plumbing");
    await expect(sidebar(page).getByRole("link", { name: "Details" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await sidebar(page).getByRole("link", { name: "Overview" }).click();
    await expect(page).toHaveURL(/\/v2\/clients\/birch$/);
    await expect(sidebar(page).locator("[aria-current]")).toHaveText(["Overview"]);
    await page.goBack();
    await expect(page).toHaveURL(/\/v2\/clients\/birch\/details\?tab=owner$/);
    await expect(sidebar(page).locator("[aria-current]")).toHaveText(["Details"]);
  });

  test("every page has its own address and title", async ({ page }) => {
    for (const [address, heading, current] of [
      ["/v2", "Dashboard", "Dashboard"],
      ["/v2/clients", "Clients", "Clients"],
      ["/v2/clients/new", "Add client", "Clients"],
      ["/v2/clients/acorn", "Acorn Roofing", "Overview"],
      ["/v2/clients/acorn/details", "Details", "Details"],
      ["/v2/clients/acorn/details/edit", "Edit details", "Details"],
      ["/v2/settings/account", "Settings", "Settings"],
      ["/v2/settings/people", "Settings", "Settings"],
      ["/v2/settings/api-keys", "Settings", "Settings"],
    ]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
      await expect(sidebar(page).locator("[aria-current=page]")).toHaveText([current]);
      await expect(page).toHaveTitle(/ \| Campaign Forge$/);
    }
  });

  test("Settings opens on Account, and a Member is refused People and API keys", async ({ page }) => {
    await page.goto("/v2/settings");
    await expect(page).toHaveURL(/\/v2\/settings\/account$/);
    const tabs = page.getByRole("navigation", { name: "Settings" });
    await expect(tabs.getByRole("link")).toHaveText(["Account", "People", "API keys"]);

    await tabs.getByRole("link", { name: "People" }).click();
    await expect(page).toHaveURL(/\/people$/);
    await page.getByLabel("View as").click();
    await page.getByRole("option", { name: "Member" }).click();
    await expect(page.getByText("Only Owners and Admins can open this page.")).toBeVisible();
    await expect(tabs.getByRole("link")).toHaveText(["Account"]);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 2, name: "Account" })).toBeVisible();
  });

  test("a deleted client's link and an unknown address say so", async ({ page }) => {
    await page.goto("/v2/clients/gone/details");
    await expect(page.getByRole("heading", { name: "This client doesn't exist" })).toBeVisible();
    await expect(switcher(page)).toHaveText("Agency");

    for (const address of ["/v2/nowhere", "/v2/clients/acorn/nowhere", "/v2/settings/nowhere"]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    }
  });

  test("says when the clients can't be read, and tries again", async ({ page }) => {
    await page.goto("/v2");
    await failStorage(page, "read");
    await page.goto("/v2/clients/acorn");
    await expect(page.getByRole("alert")).toContainText("couldn't open its saved clients");

    await allowStorage(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Acorn Roofing" })).toBeVisible();
  });

  test("signs out", async ({ page }) => {
    await page.goto("/v2/clients");
    await page.getByRole("button", { name: `Account: ${STAFF.name}` }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/v2/clients");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("says where things are kept", async ({ page }) => {
    await page.goto("/v2");
    await expect(page.getByRole("note")).toHaveText(
      "Preview. Nothing is saved to the shared database. Clients are kept in this browser only.",
    );
  });

  test("the keyboard can skip to the content", async ({ page }) => {
    await page.goto("/v2");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
  });

  test.describe("on a phone", () => {
    test.use({ viewport: PHONE, hasTouch: true });

    test("has the same menu and switcher, and nothing scrolls sideways", async ({ page }) => {
      await page.goto("/v2");
      await sidebar(page).getByRole("link", { name: "Clients" }).tap();
      await expect(page).toHaveURL(/\/v2\/clients$/);

      await switcher(page).tap();
      await expectNoSidewaysScroll(page);
      await switcherOptions(page).filter({ hasText: "Birch" }).tap();
      await expect(sidebar(page).getByRole("link")).toHaveText(["Overview", "Details"]);

      await page.getByRole("button", { name: `Account: ${STAFF.name}` }).tap();
      await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();

      for (const address of ADDRESSES) {
        await page.goto(address);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expectNoSidewaysScroll(page);
      }
    });

    test("a long client name doesn't push the page sideways", async ({ page }) => {
      const stageName = "Supercalifragilistic".repeat(8);
      await seedClients(page, [{ id: "long", stageName }]);
      await page.goto("/v2/clients/long");
      await expect(page.getByRole("heading", { level: 1, name: stageName })).toBeVisible();
      await expectNoSidewaysScroll(page);
      await switcher(page).tap();
      await expectNoSidewaysScroll(page);
    });
  });

  test("looks right", async ({ page }) => {
    for (const [address, name] of [
      ["/v2", "shell-agency"],
      ["/v2/clients/acorn", "shell-client"],
      ["/v2/settings/people", "shell-settings"],
      ["/v2/nowhere", "shell-not-found"],
    ]) {
      await page.goto(address);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await screenshots(page, name);
    }
    await page.goto("/v2");
    await switcher(page).click();
    await expect(switcherOptions(page)).toHaveCount(3);
    await screenshots(page, "shell-switcher");
  });
});
