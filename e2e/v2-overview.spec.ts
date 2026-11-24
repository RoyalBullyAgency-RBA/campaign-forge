import type { Page } from "@playwright/test";
import { DB_NAME, DB_VERSION, STORE } from "../src/v2/data/store";
import { expect, test } from "./fake-backend";
import {
  ACORN,
  allowStorage,
  BIRCH,
  expectNoSidewaysScroll,
  failStorage,
  PHONE,
  screenshots,
  seedClients,
  sidebar,
  type SeedClient,
} from "./helpers";

test.use({ signedIn: true });

const clients = (page: Page) => page.getByRole("region", { name: "Clients" });
const row = (page: Page, name: string) =>
  clients(page).getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });

/** Every field but the images, which `seedComplete` adds. */
const CEDAR: SeedClient = {
  id: "cedar",
  legalName: "Cedar Sample Painting LLC",
  stageName: "Cedar Painting",
  facadePhones: [{ id: "p1", platform: "Google", phone: "555-0102" }],
  facadeEmail: "cedar@example.com",
  website: "https://example.com",
  ownPhone: "555-0198",
  ownEmail: "own.cedar@example.com",
  services: ["Painting"],
  cities: ["Sampleton"],
  offers: ["Free estimate"],
  ownerName: "Robin Sample",
  ownerSay: "ROB-in",
  voice: "Sample voice",
  tagline: "Made-up tagline",
  colors: ["#336699"],
  reelInstructions: "Keep it short.",
};

/** Seeds clients and CEDAR with every field filled, image files included. */
async function seedComplete(page: Page, others: SeedClient[] = []) {
  await seedClients(page, [...others, CEDAR]);
  await page.evaluate(
    async ({ name, version, store, id }) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 120, height: 120 });
      const draw = canvas.getContext("2d")!;
      draw.fillStyle = "#f4c95d";
      draw.fillRect(10, 10, 100, 100);
      const file = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!)));
      await new Promise<void>((resolve, reject) => {
        const open = indexedDB.open(name, version);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const writing = open.result.transaction(store, "readwrite");
          const read = writing.objectStore(store).get(id);
          read.onsuccess = () => {
            const record = read.result;
            for (const field of ["ownerPhotos", "logos", "referenceImages"]) {
              record[field] = [
                { id: field, name: "Sample", type: "image/png", size: file.size, url: "" },
              ];
              record.files[field] = file;
            }
            writing.objectStore(store).put(record);
          };
          writing.onabort = () => reject(writing.error);
          writing.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      });
    },
    { name: DB_NAME, version: DB_VERSION, store: STORE, id: "cedar" },
  );
}

test("counts the clients and opens any of them", async ({ page }) => {
  await seedClients(page, [BIRCH, ACORN]);
  await page.goto("/v2");
  await expect(clients(page).getByText("2 clients", { exact: true })).toBeVisible();
  await expect(row(page, "Acorn Roofing")).toBeVisible();

  await clients(page).getByRole("link", { name: "Birch Plumbing" }).click();
  await expect(page).toHaveURL(/\/v2\/clients\/birch$/);
  await expect(page.getByRole("heading", { level: 1, name: "Birch Plumbing" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/v2$/);
  await expect(clients(page).getByText("2 clients", { exact: true })).toBeVisible();
});

test("shows what each client is missing, by tab, when asked", async ({ page }) => {
  await seedComplete(page, [ACORN, BIRCH]);
  await page.goto("/v2");

  const acorn = row(page, "Acorn Roofing");
  await expect(acorn.getByText("Facts 6, Owner 4, Brand 3, Reference images 1, Style 1")).toBeVisible();
  await expect(acorn.getByText("Website")).toBeHidden();
  await acorn.getByRole("button", { name: "15 missing for Acorn Roofing" }).click();
  await expect(acorn.getByRole("list", { name: "Facts" }).getByRole("listitem")).toHaveText([
    "Facade email",
    "Website",
    "Own emailNever displayed",
    "Services",
    "Cities served",
    "Offers",
  ]);
  await expect(acorn.getByRole("list", { name: "Brand" }).getByRole("listitem")).toHaveText([
    "Logos",
    "Tagline",
    "Colors",
  ]);
  await expect(acorn.getByText("555-0199")).toHaveCount(0);

  await expect(row(page, "Birch Plumbing").getByRole("button")).toHaveText(/^18 missing/);
  const cedar = row(page, "Cedar Painting");
  await expect(cedar.getByText("Nothing missing")).toBeVisible();
  await expect(cedar.getByRole("button")).toHaveCount(0);
});

const keys = (page: Page) => page.getByRole("region", { name: "API keys" });

test("says which API keys are connected, and only Owners and Admins get a link to them", async ({
  page,
}) => {
  await seedClients(page, [ACORN]);
  await page.goto("/v2");
  await expect(keys(page).getByRole("listitem")).toHaveText([
    "Leonardo: not connected",
    "ElevenLabs: not connected",
    "Claude: not connected",
  ]);
  await keys(page).getByRole("link", { name: "Manage API keys" }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/api-keys$/);

  for (const [role, links] of [
    ["Admin", 1],
    ["Member", 0],
  ] as const) {
    await page.getByLabel("View as").click();
    await page.getByRole("option", { name: role }).click();
    await expect(page.getByLabel("View as")).toHaveText(role);
    await sidebar(page).getByRole("link", { name: "Dashboard" }).click();
    await expect(keys(page).getByRole("listitem")).toHaveCount(3);
    await expect(keys(page).getByRole("link")).toHaveCount(links);
    await sidebar(page).getByRole("link", { name: "Settings" }).click();
  }
});

test("a key connected in Settings shows as connected, and alone", async ({ page }) => {
  await seedClients(page, [ACORN]);
  await page.goto("/v2/settings/api-keys");
  await page.getByRole("button", { name: "Add ElevenLabs key" }).click();
  await page.getByLabel("ElevenLabs key", { exact: true }).fill("made-up-Ocelot-key");
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("ElevenLabs shows as connected.")).toBeVisible();
  await sidebar(page).getByRole("link", { name: "Dashboard" }).click();
  await expect(keys(page).getByRole("listitem")).toHaveText([
    "Leonardo: not connected",
    "ElevenLabs: connected",
    "Claude: not connected",
  ]);
  await expect(row(page, "Acorn Roofing")).toBeVisible();
  await screenshots(page, "dashboard-key-connected");
});

test("with no clients, leads to adding one, and then counts it", async ({ page }) => {
  await page.goto("/v2");
  await expect(clients(page).getByRole("heading", { name: "No clients yet" })).toBeVisible();
  await expect(keys(page).getByRole("listitem")).toHaveCount(3);
  await clients(page).getByRole("link", { name: "Add client" }).click();
  await expect(page).toHaveURL(/\/v2\/clients\/new$/);
  await page.getByLabel("Stage company name").fill("Dogwood Fencing");
  await page.getByRole("button", { name: "Save client" }).click();
  await expect(page).toHaveURL(/\/details/);

  await page.goto("/v2");
  await expect(clients(page).getByText("1 client", { exact: true })).toBeVisible();
  await expect(row(page, "Dogwood Fencing").getByRole("button")).toHaveText(/^18 missing/);
});

test("says when the clients can't be read and tries again, while the keys still show", async ({
  page,
}) => {
  await seedClients(page, [ACORN]);
  await failStorage(page, "read");
  await page.goto("/v2");
  await expect(clients(page).getByRole("alert")).toContainText("couldn't open its saved clients");
  await expect(clients(page).getByText("No clients yet")).toHaveCount(0);
  await expect(keys(page).getByRole("listitem")).toHaveCount(3);

  await allowStorage(page);
  await clients(page).getByRole("button", { name: "Try again" }).click();
  await expect(row(page, "Acorn Roofing")).toBeVisible();
  await expect(clients(page).getByRole("alert")).toHaveCount(0);
});

test("says the clients are loading, while the keys already show", async ({ page }) => {
  // A browser that never finishes opening its storage.
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest;
  });
  await page.goto("/v2");
  await expect(clients(page).getByRole("status")).toHaveText("Loading clients…");
  await expect(keys(page).getByRole("listitem")).toHaveCount(3);
});

const tab = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const fields = (page: Page, name: string, which: "Filled" | "Missing") =>
  tab(page, name).getByRole("list", { name: which }).getByRole("listitem");

test("a client's Overview shows what is filled and missing by tab", async ({ page }) => {
  await seedClients(page, [ACORN]);
  await page.goto("/v2/clients/acorn");

  await expect(page.getByText("4 of 19 filled", { exact: true })).toBeVisible();
  await expect(tab(page, "Facts").getByText("4 of 10 filled", { exact: true })).toBeVisible();
  await expect(fields(page, "Facts", "Filled")).toHaveText([
    "Legal company name",
    "Stage company name",
    "Facade phones",
    "Own phoneNever displayed",
  ]);
  await expect(fields(page, "Facts", "Missing")).toHaveText([
    "Facade email",
    "Website",
    "Own emailNever displayed",
    "Services",
    "Cities served",
    "Offers",
  ]);
  for (const [name, count, missing] of [
    ["Owner", "0 of 4 filled", ["Name", "How to say it", "Reference photos", "Voice"]],
    ["Brand", "0 of 3 filled", ["Logos", "Tagline", "Colors"]],
    ["Reference images", "0 of 1 filled", ["Reference images"]],
    ["Style", "0 of 1 filled", ["Reel instructions"]],
  ] as const) {
    await expect(tab(page, name).getByText(count, { exact: true })).toBeVisible();
    await expect(fields(page, name, "Missing")).toHaveText([...missing]);
    await expect(fields(page, name, "Filled")).toHaveCount(0);
  }
});

test("the Overview links each tab to its details, and back returns", async ({ page }) => {
  await seedClients(page, [ACORN]);
  await page.goto("/v2/clients/acorn");
  for (const [name, key] of [
    ["Facts", "facts"],
    ["Owner", "owner"],
    ["Brand", "brand"],
    ["Reference images", "reference"],
    ["Style", "style"],
  ]) {
    await tab(page, name).getByRole("link", { name: `Open ${name}` }).click();
    await expect(page).toHaveURL(`/v2/clients/acorn/details?tab=${key}`);
    await page.goBack();
    await expect(page).toHaveURL(/\/v2\/clients\/acorn$/);
  }
});

test("the Overview reads well complete and follows the client's changes", async ({ page }) => {
  await seedComplete(page);
  await page.goto("/v2/clients/cedar");
  await expect(page.getByText("Nothing missing. 19 of 19 filled", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Missing" })).toHaveCount(0);
  await expect(fields(page, "Owner", "Filled")).toHaveCount(4);
  await expect(page.getByRole("main")).not.toContainText("555-0198");
  await expect(page.getByRole("main")).not.toContainText("own.cedar@example.com");

  await seedClients(page, [{ ...CEDAR, website: "", ownerSay: "" }]);
  await page.goto("/v2/clients/cedar");
  await expect(page.getByText("14 of 19 filled", { exact: true })).toBeVisible();
  await expect(fields(page, "Facts", "Missing")).toHaveText(["Website"]);
  await expect(fields(page, "Owner", "Missing")).toHaveText(["How to say it", "Reference photos"]);
  await page.goto("/v2");
  await expect(row(page, "Cedar Painting").getByRole("button")).toHaveText(/^5 missing/);
});

test("a half-filled Facade phone counts as missing", async ({ page }) => {
  await seedClients(page, [
    { ...ACORN, facadePhones: [{ id: "p1", platform: "", phone: "555-0101" }] },
  ]);
  await page.goto("/v2/clients/acorn");
  await expect(tab(page, "Facts").getByText("3 of 10 filled", { exact: true })).toBeVisible();
  await expect(fields(page, "Facts", "Missing").first()).toHaveText("Facade phones");
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("nothing scrolls sideways, even with long names", async ({ page }) => {
    const unbroken = "Supercalifragilistic".repeat(8);
    const worded = "The Very Long Sample Company Name of Greater Sampleton ".repeat(4).trim();
    await seedComplete(page, [
      ACORN,
      { id: "unbroken", stageName: unbroken },
      { id: "worded", stageName: worded },
    ]);
    await page.goto("/v2");
    for (const name of [unbroken, worded, "Acorn Roofing"]) {
      await row(page, name).getByRole("button").tap();
      await expect(row(page, name).getByRole("list", { name: "Owner" })).toBeVisible();
      await expectNoSidewaysScroll(page);
    }
    await row(page, worded).getByRole("link").tap();
    await expect(page.getByRole("heading", { level: 1, name: worded })).toBeVisible();
    await expectNoSidewaysScroll(page);
    for (const id of ["unbroken", "acorn", "cedar"]) {
      await page.goto(`/v2/clients/${id}`);
      await expect(page.getByRole("link", { name: "Open Style" })).toBeVisible();
      await expectNoSidewaysScroll(page);
    }
  });
});

test("looks right", async ({ page }) => {
  await page.goto("/v2");
  await expect(clients(page).getByRole("heading", { name: "No clients yet" })).toBeVisible();
  await screenshots(page, "dashboard-empty");

  await seedComplete(page, [ACORN, BIRCH]);
  await page.goto("/v2");
  await row(page, "Acorn Roofing").getByRole("button").click();
  await expect(row(page, "Cedar Painting")).toBeVisible();
  await screenshots(page, "dashboard-clients");

  for (const [id, name] of [
    ["acorn", "overview-partly"],
    ["birch", "overview-only-name"],
    ["cedar", "overview-complete"],
  ]) {
    await page.goto(`/v2/clients/${id}`);
    await expect(page.getByRole("link", { name: "Open Style" })).toBeVisible();
    await screenshots(page, name);
  }

  await failStorage(page, "read");
  await page.goto("/v2");
  await expect(clients(page).getByRole("alert")).toBeVisible();
  await screenshots(page, "dashboard-failed");
});
