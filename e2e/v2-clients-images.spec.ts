import type { Page } from "@playwright/test";
import { expect, test } from "./fake-backend";
import {
  ACORN,
  allowStorage,
  BIRCH,
  expectNoSidewaysScroll,
  failStorage,
  leaveDialog,
  PHONE,
  screenshots,
  seedClients,
} from "./helpers";

test.use({ signedIn: true });

const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Details" }).getByRole("link", { name, exact: true });
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const box = (page: Page, label: string) => page.getByRole("textbox", { name: label, exact: true });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const save = (page: Page) => press(page, "Save client");

async function edit(page: Page, id: string, tabKey: string) {
  await page.goto(`/v2/clients/${id}/details/edit?tab=${tabKey}`);
  await expect(page.getByRole("heading", { level: 1, name: "Edit details" })).toBeVisible();
}

type Upload = { name: string; mimeType: string; buffer: Buffer };

/** A made-up picture, drawn here: a roof and words on a background, or on none. */
async function drawn(
  page: Page,
  name: string,
  words: string,
  ink: string,
  paper?: string,
): Promise<Upload> {
  const mimeType = name.endsWith(".webp")
    ? "image/webp"
    : name.endsWith(".jpg")
      ? "image/jpeg"
      : "image/png";
  const address = await page.evaluate(
    ({ words, ink, paper, mimeType }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 320;
      const pen = canvas.getContext("2d")!;
      if (paper) {
        pen.fillStyle = paper;
        pen.fillRect(0, 0, 480, 320);
      }
      pen.fillStyle = ink;
      pen.beginPath();
      pen.moveTo(160, 180);
      pen.lineTo(240, 70);
      pen.lineTo(320, 180);
      pen.fill();
      pen.font = "bold 56px sans-serif";
      pen.textAlign = "center";
      pen.fillText(words, 240, 260);
      return canvas.toDataURL(mimeType);
    },
    { words, ink, paper, mimeType },
  );
  return { name, mimeType, buffer: Buffer.from(address.split(",")[1], "base64") };
}

const pdf: Upload = {
  name: "notes.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("notes"),
};

/** Presses a button that asks for files, and gives them. */
async function choose(page: Page, button: string, files: Upload[]) {
  const asked = page.waitForEvent("filechooser");
  await press(page, button);
  const chooser = await asked;
  await chooser.setFiles(chooser.isMultiple() ? files : files[0]);
}

/** A field's pictures, in order, each checked to have really been drawn. */
async function expectPictures(page: Page, label: string, names: string[]) {
  const pictures = group(page, label).getByRole("listitem");
  await expect(pictures).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    const image = pictures.nth(index).getByRole("img", { name, exact: true });
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(480);
  }
}

test("photos, logos and named reference images save and survive a reload", async ({ page }) => {
  await seedClients(page, [BIRCH]);
  await edit(page, "birch", "owner");
  await choose(page, "Add reference photo", [
    await drawn(page, "front.jpg", "Front", "#fff", "#456"),
    await drawn(page, "side.webp", "Side", "#fff", "#654"),
  ]);
  await expectPictures(page, "Reference photos", ["front.jpg", "side.webp"]);
  await tab(page, "Brand").click();
  await choose(page, "Add logo", [await drawn(page, "light.png", "BIRCH", "#fff")]);
  await choose(page, "Add logo", [await drawn(page, "dark.png", "BIRCH", "#000")]);
  await expectPictures(page, "Logos", ["light.png", "dark.png"]);
  await tab(page, "Reference images").click();
  await choose(page, "Add reference image", [
    await drawn(page, "one.png", "One", "#fff", "#363"),
    await drawn(page, "two.png", "Two", "#fff", "#633"),
  ]);
  await group(page, "Reference image 1").getByLabel("Name").fill("Roof cricket");
  await group(page, "Reference image 2").getByLabel("Name").fill("Drip edge");
  await save(page);
  await expect(page).toHaveURL(/\/details\?tab=reference$/);
  await page.reload();
  await expectPictures(page, "Reference images", ["Roof cricket", "Drip edge"]);
  await tab(page, "Brand").click();
  await expectPictures(page, "Logos", ["light.png", "dark.png"]);
  // Each is on white and on black, so either version can be checked.
  await expect(group(page, "Logos").locator("img")).toHaveCount(4);
  await tab(page, "Owner").click();
  await expectPictures(page, "Reference photos", ["front.jpg", "side.webp"]);

  await page.goto("/v2/clients");
  await expect(page.getByRole("list", { name: "Clients" }).locator("img")).toHaveCount(1);
});

test("a logo can be replaced, and pictures removed, only once saved", async ({ page }) => {
  await seedClients(page, [BIRCH]);
  await edit(page, "birch", "brand");
  await choose(page, "Add logo", [
    await drawn(page, "a.png", "A", "#fff"),
    await drawn(page, "b.png", "B", "#fff"),
    await drawn(page, "c.png", "C", "#fff"),
  ]);
  await expectPictures(page, "Logos", ["a.png", "b.png", "c.png"]);
  await tab(page, "Owner").click();
  await choose(page, "Add reference photo", [
    await drawn(page, "face.png", "Face", "#fff", "#456"),
  ]);
  await expectPictures(page, "Reference photos", ["face.png"]);
  await save(page);
  await expect(page).toHaveURL(/\/details\?tab=owner$/);
  await expectPictures(page, "Reference photos", ["face.png"]);

  await page.getByRole("link", { name: "Edit" }).click();
  await press(page, "Remove reference photo 1");
  await tab(page, "Brand").click();
  await choose(page, "Replace logo 2", [await drawn(page, "new-b.png", "New", "#fff")]);
  await expectPictures(page, "Logos", ["a.png", "new-b.png", "c.png"]);
  await press(page, "Remove logo 1");
  await expectPictures(page, "Logos", ["new-b.png", "c.png"]);
  await press(page, "Cancel");
  await leaveDialog(page).getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/details\?tab=brand$/);
  await expectPictures(page, "Logos", ["a.png", "b.png", "c.png"]);

  await page.getByRole("link", { name: "Edit" }).click();
  await choose(page, "Replace logo 2", [await drawn(page, "new-b.png", "New", "#fff")]);
  await press(page, "Remove logo 1");
  await expectPictures(page, "Logos", ["new-b.png", "c.png"]);
  await tab(page, "Owner").click();
  await press(page, "Remove reference photo 1");
  await save(page);
  await expect(page).toHaveURL(/\/details\?tab=owner$/);
  await page.reload();
  await expect(group(page, "Reference photos")).toContainText("Not added");
  await tab(page, "Brand").click();
  await expectPictures(page, "Logos", ["new-b.png", "c.png"]);
});

for (const [button, label, tabKey] of [
  ["Add logo", "Logos", "brand"],
  ["Add reference photo", "Reference photos", "owner"],
  ["Add reference image", "Reference images", "reference"],
]) {
  test(`${label}: files that can't be used are refused with the reason, and the rest kept`, async ({
    page,
  }) => {
    await seedClients(page, [BIRCH]);
    await edit(page, "birch", tabKey);
    await choose(page, button, [await drawn(page, "first.png", "First", "#fff", "#456")]);
    await expectPictures(page, label, ["first.png"]);
    await choose(page, button, [
      pdf,
      { name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
      { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not an image") },
      await drawn(page, "second.png", "Second", "#fff", "#654"),
    ]);
    const refusals = group(page, label).getByRole("alert");
    await expect(refusals).toContainText("notes.pdf isn't a PNG, JPG or WebP image.");
    await expect(refusals).toContainText("huge.png is larger than 10 MB.");
    await expect(refusals).toContainText("broken.png can't be opened as an image.");
    await expectPictures(page, label, ["first.png", "second.png"]);

    // A refusal doesn't stop the rest from being saved.
    await tab(page, "Facts").click();
    await box(page, "Own phone").fill("555-0177");
    await save(page);
    await expect(page).toHaveURL(/\/details\?tab=facts$/);
    await expect(group(page, "Own phone")).toContainText("555-0177");
    await tab(page, label === "Logos" ? "Brand" : label === "Reference photos" ? "Owner" : label).click();
    await expectPictures(page, label, ["first.png", "second.png"]);
  });
}

test("a refused replacement keeps the logo that was there", async ({ page }) => {
  await seedClients(page, [BIRCH]);
  await edit(page, "birch", "brand");
  await choose(page, "Add logo", [await drawn(page, "good.png", "Good", "#fff")]);
  await choose(page, "Replace logo 1", [pdf]);
  await expect(group(page, "Logos").getByRole("alert")).toContainText("notes.pdf isn't a PNG");
  await expectPictures(page, "Logos", ["good.png"]);
});

test("a failed save keeps the chosen images for the next try", async ({ page }) => {
  await seedClients(page, [BIRCH]);
  await edit(page, "birch", "reference");
  await choose(page, "Add reference image", [await drawn(page, "one.png", "One", "#fff", "#363")]);
  await group(page, "Reference image 1").getByLabel("Name").fill("Roof cricket");
  await failStorage(page, "save", "full");
  await save(page);
  await expect(page.getByRole("alert")).toContainText("Remove some images and try again.");
  await expect(group(page, "Reference image 1").getByLabel("Name")).toHaveValue("Roof cricket");
  await allowStorage(page);
  await save(page);
  await expect(page).toHaveURL(/\/details\?tab=reference$/);
  await page.reload();
  await expectPictures(page, "Reference images", ["Roof cricket"]);
});

const FILLED = {
  ...ACORN,
  facadePhones: [
    { id: "p1", platform: "Facebook", phone: "555-0101" },
    { id: "p2", platform: "Google Business Profile", phone: "555-0102" },
    { id: "p3", platform: "Instagram", phone: "555-0103" },
  ],
  facadeEmail: "acorn-roofing@example.com",
  website: "https://acorn-roofing.example.com",
  ownEmail: "sam@example.com",
  services: ["Roof repair", "Roof replacement", "Gutter installation", "Storm damage inspection"],
  cities: ["Sampleville", "North Sampleville", "Testburg"],
  offers: ["Free roof inspection", "$500 off a full replacement"],
  ownerName: "Sam Acorn",
  ownerSay: "SAM AY-korn",
  voice: "Warm Sam",
  tagline: "Roofs that outlast the storm",
  colors: ["#1F4E3D", "#F2C94C", "#101418"],
  reelInstructions:
    "Open on the roof, never on the office.\n\nSay the stage name once in the first three seconds. Use the Facebook number on Facebook and the Google number on Google.\n\nEnd on the logo over black, with the tagline under it.",
};

/** Adds the pictures to a seeded client and saves them. */
async function addPictures(page: Page, id: string) {
  await edit(page, id, "owner");
  await choose(page, "Add reference photo", [
    await drawn(page, "sam-front.jpg", "Sam", "#f6e7d8", "#6b4f3a"),
    await drawn(page, "sam-on-site.jpg", "On site", "#e8eef2", "#3d5566"),
  ]);
  await expectPictures(page, "Reference photos", ["sam-front.jpg", "sam-on-site.jpg"]);
  await tab(page, "Brand").click();
  await choose(page, "Add logo", [
    await drawn(page, "acorn-dark.png", "ACORN", "#1F4E3D"),
    await drawn(page, "acorn-white.png", "ACORN", "#ffffff"),
  ]);
  await expectPictures(page, "Logos", ["acorn-dark.png", "acorn-white.png"]);
  await tab(page, "Reference images").click();
  await choose(page, "Add reference image", [
    await drawn(page, "cricket.jpg", "Cricket", "#d9d4c8", "#5b5347"),
    await drawn(page, "drip-edge.jpg", "Drip edge", "#e4e9ee", "#47525b"),
    await drawn(page, "ridge-vent.jpg", "Ridge vent", "#efe6d2", "#7a5b36"),
  ]);
  for (const [row, name] of [[1, "Roof cricket"], [2, "Drip edge"], [3, "Ridge vent"]]) {
    await group(page, `Reference image ${row}`).getByLabel("Name").fill(String(name));
  }
  await save(page);
  await expect(page).toHaveURL(/\/details\?tab=reference$/);
}

const TAB_KEYS = ["facts", "owner", "brand", "reference", "style"];

test.describe("on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("nothing scrolls sideways, with everything long", async ({ page }) => {
    test.slow(); // It loads every tab, to read and to edit.
    const long = "Supercalifragilistic".repeat(6);
    const many = Array.from({ length: 12 }, (_, index) => `${long}${index}`);
    await seedClients(page, [
      {
        id: "long",
        legalName: long,
        stageName: long,
        facadePhones: [{ id: "p", platform: long, phone: "555-0101" }, { id: "q", platform: "", phone: long }],
        facadeEmail: `${long}@example.com`,
        website: `https://example.com/${long}`,
        ownPhone: long,
        ownEmail: `${long}@example.com`,
        services: many,
        cities: many,
        offers: many,
        ownerName: long,
        ownerSay: long,
        voice: long,
        tagline: long,
        colors: Array.from({ length: 12 }, () => "#ABCDEF"),
        reelInstructions: long,
      },
    ]);
    await page.goto("/v2/clients");
    await expect(page.getByRole("link", { name: long }).first()).toBeVisible();
    await expectNoSidewaysScroll(page);

    await edit(page, "long", "brand");
    await choose(page, "Add logo", [await drawn(page, `${"logo".repeat(30)}.png`, "Logo", "#fff")]);
    await choose(page, "Add logo", [{ ...pdf, name: `${"notes".repeat(20)}.pdf` }]);
    await expect(group(page, "Logos").getByRole("alert")).toBeVisible();
    await expectNoSidewaysScroll(page);
    await tab(page, "Reference images").tap();
    await choose(page, "Add reference image", [await drawn(page, `${"photo".repeat(30)}.png`, "Photo", "#fff", "#456")]);
    await tab(page, "Owner").tap();
    await choose(page, "Add reference photo", [await drawn(page, `${"owner".repeat(30)}.png`, "Photo", "#fff", "#456")]);
    await expect(group(page, "Reference photos").getByRole("listitem")).toHaveCount(1);
    await save(page);
    await expect(page).toHaveURL(/\/details\?tab=owner$/);

    for (const path of ["details", "details/edit"]) {
      for (const key of TAB_KEYS) {
        await page.goto(`/v2/clients/long/${path}?tab=${key}`);
        await expect(tab(page, "Style")).toBeInViewport();
        await expectNoSidewaysScroll(page);
      }
    }
    await page.goto("/v2/clients/long/details");
    await press(page, "Delete");
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});

test("looks right", async ({ page }) => {
  test.slow();
  await page.goto("/v2/clients");
  await expect(page.getByRole("heading", { name: "No clients yet" })).toBeVisible();
  await screenshots(page, "clients-list-empty");
  await page.goto("/v2/clients/new");
  await page.getByLabel("Stage company name").fill("Cedar Landscaping");
  await screenshots(page, "clients-new");

  await seedClients(page, [FILLED, BIRCH, { id: "cedar", stageName: "Cedar Landscaping" }]);
  await addPictures(page, "acorn");
  await page.goto("/v2/clients");
  await expect(page.getByRole("list", { name: "Clients" }).getByRole("link")).toHaveCount(3);
  await screenshots(page, "clients-list");
  for (const key of TAB_KEYS) {
    await page.goto(`/v2/clients/acorn/details?tab=${key}`);
    await expect(tab(page, "Style")).toBeVisible();
    await screenshots(page, `clients-details-${key}`);
  }
  await page.goto("/v2/clients/birch/details");
  await expect(page.getByText("Not added").first()).toBeVisible();
  await screenshots(page, "clients-details-missing");

  for (const key of TAB_KEYS) {
    await edit(page, "acorn", key);
    await screenshots(page, `clients-edit-${key}`);
  }

  await edit(page, "acorn", "facts");
  await box(page, "Website").fill("not a link");
  await box(page, "Own email").fill("sam at example");
  await save(page);
  await expect(page.getByText("Enter a link like https://example.com.")).toBeVisible();
  await screenshots(page, "clients-validation-error");
  await tab(page, "Brand").click();
  await choose(page, "Add logo", [pdf]);
  await expect(page.getByRole("alert")).toBeVisible();
  await press(page, "Add color");
  await box(page, "Color 4").fill("blue");
  await screenshots(page, "clients-validation-error-brand");

  await edit(page, "acorn", "style");
  await failStorage(page, "save");
  await save(page);
  await expect(page.getByRole("alert")).toBeVisible();
  await screenshots(page, "clients-save-failed");

  await page.goto("/v2/clients/acorn/details");
  await press(page, "Delete");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await screenshots(page, "clients-delete");
});
