// A Profile's photos, of people and of reference objects, are private: each comes from Storage
// through a link signed for the teammate reading it. A save reads the Profile again, and a photo
// that didn't change keeps the link the page already has, so the browser neither asks for a new
// link nor downloads the photo again. A photo just added gets its own link, and one removed goes.
import type { Locator, Page } from "@playwright/test";

import { newClient } from "../clients";
import { newPerson } from "../people";
import { newObject } from "../reference-objects";
import { newTeammate } from "../team";
import { CALLUM } from "../voices";
import { photos, pickFiles } from "./files";
import { expect, test } from "./fixtures";
import { objectRow, personCard, section, signIn, toasted } from "./steps";

/** Where a photo's file is downloaded from: Storage, through a link signed for it. */
const PHOTO = "/storage/v1/object/sign/photos/";

/**
 * What the page fetches from here on: each photo it downloads, by where it's kept, and each link
 * to a photo the server signs and sends it on a read of the Profile.
 */
function watchPhotos(page: Page) {
  const downloaded: string[] = [];
  const reads: Promise<string>[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.includes(PHOTO)) downloaded.push(url.pathname.split(PHOTO)[1] ?? "");
  });
  page.on("response", (response) => {
    const request = response.request();
    if (request.method() === "GET" && request.url().includes("/_serverFn/")) {
      reads.push(response.text());
    }
  });
  return {
    downloaded: () => downloaded.length,
    signed: async () => {
      const bodies = await Promise.all(reads);
      return bodies.reduce((links, body) => links + body.split(PHOTO).length - 1, 0);
    },
  };
}

/** Each photo on a card is downloaded and shown. */
async function photosShown(card: Locator, names: string[]) {
  await expect(card.getByRole("figure")).toHaveCount(names.length);
  for (const [at, name] of names.entries()) {
    const photo = card.getByRole("figure").nth(at).getByRole("img", { name });
    await expect(photo).toHaveJSProperty("naturalWidth", 96);
  }
}

test("An owner saves a Profile without downloading unchanged photos again", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, "Riverside Roofing", {
    businessName: "Riverside Roofing & Gutters",
    phone: "(217) 555-0148",
  });
  await newPerson(id, {
    name: "Rivet the beaver",
    title: "Mascot",
    voice: CALLUM,
    photos: photos("rivet-front.png", "rivet-waving.png", "rivet-on-roof.png"),
  });
  await newObject(id, "Roof cricket", photos("cricket-front.png", "cricket-side.png"));
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const rivet = personCard(page, "Rivet the beaver");
  const cricket = objectRow(page, "Roof cricket");
  await photosShown(rivet, ["rivet-front.png", "rivet-waving.png", "rivet-on-roof.png"]);
  await photosShown(cricket, ["cricket-front.png", "cricket-side.png"]);
  await section(page, "People").getByRole("heading", { name: "People" }).scrollIntoViewIfNeeded();
  await shot("profile-with-photos");

  // A save of the business reads the whole Profile again: no photo on it changed.
  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  await business.getByRole("textbox", { name: "Phone" }).fill("(217) 555-0199");
  const afterBusiness = watchPhotos(page);
  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(business.getByText("(217) 555-0199", { exact: true })).toBeVisible();
  await photosShown(rivet, ["rivet-front.png", "rivet-waving.png", "rivet-on-roof.png"]);
  await photosShown(cricket, ["cricket-front.png", "cricket-side.png"]);
  await shot("business-saved");
  expect(afterBusiness.downloaded(), "Photos downloaded again").toBe(0);
  expect(await afterBusiness.signed(), "Links signed again").toBe(0);

  // A person's save that drops one photo and adds another: only the new one is fetched.
  await rivet.getByRole("button", { name: "Edit" }).click();
  const editor = personCard(page, "Editing Rivet the beaver");
  await editor.getByRole("button", { name: "Remove rivet-waving.png" }).click();
  await pickFiles(
    page,
    editor.getByRole("button", { name: "Add photos", exact: true }),
    photos("rivet-hard-hat.png"),
  );
  await expect(editor.getByRole("figure")).toHaveCount(3);
  await editor.getByRole("button", { name: "Add photos", exact: true }).scrollIntoViewIfNeeded();
  await shot("photo-swapped");
  const afterPerson = watchPhotos(page);
  await editor.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  await photosShown(rivet, ["rivet-front.png", "rivet-on-roof.png", "rivet-hard-hat.png"]);
  await photosShown(cricket, ["cricket-front.png", "cricket-side.png"]);
  await rivet.scrollIntoViewIfNeeded();
  await shot("person-saved");
  expect(afterPerson.downloaded(), "Photos downloaded").toBe(1);
  expect(await afterPerson.signed(), "Links signed").toBe(1);
});
