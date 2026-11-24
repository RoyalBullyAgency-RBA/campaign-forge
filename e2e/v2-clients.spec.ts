import type { Page } from "@playwright/test";
import { expect, test } from "./fake-backend";
import { ACORN, allowStorage, BIRCH, failStorage, seedClients } from "./helpers";

test.use({ signedIn: true });

const list = (page: Page) => page.getByRole("list", { name: "Clients" });
const save = (page: Page) => page.getByRole("button", { name: "Save client" }).click();

test.describe("the list", () => {
  test("shows every client by name and opens one", async ({ page }) => {
    await seedClients(page, [BIRCH, ACORN]);
    await page.goto("/v2/clients");
    await expect(list(page).getByRole("link")).toHaveText(["Acorn Roofing", "Birch Plumbing"]);
    await list(page).getByRole("link", { name: "Birch Plumbing" }).click();
    await expect(page).toHaveURL(/\/v2\/clients\/birch$/);
  });

  test("with no clients, leads to adding one", async ({ page }) => {
    await page.goto("/v2/clients");
    await expect(page.getByRole("heading", { name: "No clients yet" })).toBeVisible();
    await page.getByRole("link", { name: "Add client" }).click();
    await expect(page).toHaveURL(/\/v2\/clients\/new$/);
  });

  test("says when the clients can't be read, and tries again", async ({ page }) => {
    await seedClients(page, [ACORN]);
    await page.goto("/v2");
    await failStorage(page, "read");
    await page.goto("/v2/clients");
    await expect(page.getByRole("alert")).toContainText("couldn't open its saved clients");
    await expect(page.getByText("No clients yet")).toBeHidden();
    await allowStorage(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(list(page).getByRole("link")).toHaveText(["Acorn Roofing"]);
  });
});

test.describe("adding a client", () => {
  for (const label of ["Legal company name", "Stage company name"]) {
    test(`needs only a ${label.toLowerCase()}`, async ({ page }) => {
      await page.goto("/v2/clients/new");
      await page.getByLabel(label).fill("Cedar Landscaping");
      await save(page);
      await expect(page).toHaveURL(/\/v2\/clients\/[^/]+\/details$/);
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Details" })).toBeVisible();
      await page.goto("/v2/clients");
      await expect(list(page).getByRole("link")).toHaveText(["Cedar Landscaping"]);
    });
  }

  test("is refused with neither name, and the problem is where the person is", async ({ page }) => {
    await page.goto("/v2/clients/new");
    await page.getByLabel("Stage company name").fill("   ");
    await save(page);
    const legal = page.getByLabel("Legal company name");
    await expect(legal).toBeFocused();
    await expect(legal).toHaveAccessibleDescription(/Add a legal or stage company name\./);
    await expect(page).toHaveURL(/\/v2\/clients\/new$/);

    await legal.fill("Cedar Sample LLC");
    await expect(page.getByText("Add a legal or stage company name.")).toBeHidden();
    await save(page);
    await expect(page).toHaveURL(/\/details$/);
  });

  test("keeps the typing when the save fails, and works on the next try", async ({ page }) => {
    await page.goto("/v2/clients/new");
    await page.getByLabel("Legal company name").fill("Cedar Sample LLC");
    await page.getByLabel("Stage company name").fill("Cedar Landscaping");
    await failStorage(page, "save");
    await save(page);
    await expect(page.getByRole("alert")).toContainText("couldn't save the client");
    await expect(page.getByLabel("Legal company name")).toHaveValue("Cedar Sample LLC");
    await expect(page.getByLabel("Stage company name")).toHaveValue("Cedar Landscaping");
    await allowStorage(page);
    await save(page);
    await expect(page).toHaveURL(/\/details$/);
  });
});

const tabs = (page: Page) => page.getByRole("navigation", { name: "Details" });
/** A field on the read page, by its label. */
const field = (page: Page, key: string) => page.getByRole("group", { name: key, exact: true });

const FULL = {
  ...ACORN,
  facadeEmail: "acorn@example.com",
  website: "https://acorn.example.com/roofs",
  ownEmail: "owner@example.com",
  services: ["Roof repair", "Gutters"],
  cities: ["Sampleville"],
  offers: ["Free inspection"],
  ownerName: "Sam Acorn",
  ownerSay: "SAM AY-korn",
  voice: "Warm Sam",
  tagline: "Roofs that last",
  colors: ["#1A2B3C", "#F2C94C"],
  reelInstructions: "Open on the roof.\nEnd on the logo.",
};

test.describe("reading details", () => {
  test("shows every field, tab by tab, with links where they help", async ({ page }) => {
    await seedClients(page, [FULL]);
    await page.goto("/v2/clients/acorn/details");
    await expect(tabs(page).getByRole("link")).toHaveText([
      "Facts", "Owner", "Brand", "Reference images", "Style",
    ]);
    await expect(field(page, "Legal company name")).toContainText("Acorn Sample Roofing LLC");
    await expect(field(page, "Stage company name")).toContainText("Acorn Roofing");
    await expect(field(page, "Facade phones")).toContainText("Facebook");
    await expect(field(page, "Facade phones").getByRole("link", { name: "555-0101" })).toHaveAttribute("href", "tel:555-0101");
    await expect(field(page, "Facade email").getByRole("link")).toHaveAttribute("href", "mailto:acorn@example.com");
    await expect(field(page, "Website").getByRole("link")).toHaveAttribute("href", "https://acorn.example.com/roofs");
    await expect(field(page, "Own phone")).toContainText("555-0199");
    await expect(field(page, "Own email")).toContainText("owner@example.com");
    await expect(field(page, "Services").getByRole("listitem")).toHaveText(["Roof repair", "Gutters"]);
    await expect(field(page, "Cities served").getByRole("listitem")).toHaveText(["Sampleville"]);
    await expect(field(page, "Offers").getByRole("listitem")).toHaveText(["Free inspection"]);

    await tabs(page).getByRole("link", { name: "Owner" }).click();
    await expect(field(page, "Name")).toContainText("Sam Acorn");
    await expect(field(page, "How to say it")).toContainText("SAM AY-korn");
    await expect(field(page, "Voice")).toContainText("Warm Sam");
    await tabs(page).getByRole("link", { name: "Brand" }).click();
    await expect(field(page, "Tagline")).toContainText("Roofs that last");
    await expect(field(page, "Colors").getByRole("listitem")).toHaveText(["#1A2B3C", "#F2C94C"]);
    await tabs(page).getByRole("link", { name: "Style" }).click();
    await expect(field(page, "Reel instructions")).toContainText("Open on the roof.");
  });

  test("explains Facade and Own, and marks Own as never displayed", async ({ page }) => {
    await seedClients(page, [FULL]);
    await page.goto("/v2/clients/acorn/details");
    for (const key of ["Facade phones", "Facade email"]) {
      await expect(field(page, key)).toContainText("A Royal Bully phone or email that forwards to the client and can be tracked.");
      await expect(field(page, key)).not.toContainText("Never displayed");
    }
    for (const key of ["Own phone", "Own email"]) {
      await expect(field(page, key)).toContainText("The client's own phone or email. It is never displayed in content.");
      await expect(field(page, key).getByText("Never displayed", { exact: true })).toBeVisible();
    }
  });

  test("says what isn't added, and half a Facade phone isn't hidden", async ({ page }) => {
    await seedClients(page, [{ ...BIRCH, facadePhones: [{ id: "p", platform: "", phone: "555-0102" }] }]);
    await page.goto("/v2/clients/birch/details");
    await expect(page.getByText("Not added")).toHaveCount(9);
    await expect(field(page, "Facade phones")).toContainText("555-0102");
    await expect(field(page, "Facade phones")).toContainText("Not added");
    for (const [tab, missing] of [["owner", 4], ["brand", 3], ["reference", 1], ["style", 1]] as const) {
      await page.goto(`/v2/clients/birch/details?tab=${tab}`);
      await expect(page.getByText("Not added")).toHaveCount(missing);
    }
  });

  test("keeps the tab in the address, and back goes to the one before", async ({ page }) => {
    await seedClients(page, [FULL]);
    await page.goto("/v2/clients/acorn/details?tab=style");
    await expect(tabs(page).locator("[aria-current=page]")).toHaveText("Style");
    await tabs(page).getByRole("link", { name: "Brand" }).click();
    await expect(page).toHaveURL(/\?tab=brand$/);
    await page.reload();
    await expect(tabs(page).locator("[aria-current=page]")).toHaveText("Brand");
    await page.goBack();
    await expect(tabs(page).locator("[aria-current=page]")).toHaveText("Style");
    await page.goto("/v2/clients/acorn/details?tab=nonsense");
    await expect(tabs(page).locator("[aria-current=page]")).toHaveText("Facts");
  });

  test("can't be typed into, and Edit opens the same tab", async ({ page }) => {
    await seedClients(page, [FULL]);
    await page.goto("/v2/clients/acorn/details?tab=owner");
    await expect(field(page, "Name")).toBeVisible();
    await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
    await page.getByRole("link", { name: "Edit" }).click();
    await expect(page).toHaveURL(/\/v2\/clients\/acorn\/details\/edit\?tab=owner$/);
  });
});

test.describe("deleting", () => {
  const dialog = (page: Page) => page.getByRole("alertdialog", { name: "Delete Acorn Roofing?" });

  test("asks first, then goes to the list, and the old link says it doesn't exist", async ({ page }) => {
    await seedClients(page, [ACORN, BIRCH]);
    await page.goto("/v2/clients/acorn/details");
    await page.getByRole("button", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(field(page, "Stage company name")).toContainText("Acorn Roofing");

    await page.getByRole("button", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete client" }).click();
    await expect(page).toHaveURL(/\/v2\/clients$/);
    await expect(list(page).getByRole("link")).toHaveText(["Birch Plumbing"]);

    await page.goto("/v2/clients/acorn/details");
    await expect(page.getByRole("heading", { name: "This client doesn't exist" })).toBeVisible();
    await page.goto("/v2/clients/acorn/details/edit");
    await expect(page.getByRole("heading", { name: "This client doesn't exist" })).toBeVisible();
  });

  test("says when it fails, keeps the client, and works on the next try", async ({ page }) => {
    await seedClients(page, [ACORN]);
    await page.goto("/v2/clients/acorn/details");
    await failStorage(page, "save");
    await page.getByRole("button", { name: "Delete" }).click();
    await dialog(page).getByRole("button", { name: "Delete client" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("couldn't delete the client");
    await expect(page).toHaveURL(/\/acorn\/details$/);
    await allowStorage(page);
    await dialog(page).getByRole("button", { name: "Delete client" }).click();
    await expect(page).toHaveURL(/\/v2\/clients$/);
    await expect(page.getByRole("heading", { name: "No clients yet" })).toBeVisible();
  });
});
