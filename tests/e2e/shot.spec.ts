// A screenshot is of a page that has finished changing, photos included: shot() (fixtures.ts)
// isn't taken while an image in view is still on its way, or the proof shows blank tiles where a
// person's photos are. Each read of a Profile signs a new link for every photo, so the browser
// fetches them all again after every save, and a journey that waits for the text it changed can
// reach its screenshot before they arrive. This holds a Profile's photos back to show the wait.
import type { Page, Route } from "@playwright/test";

import { newClient, ownName } from "../clients";
import { newPerson } from "../people";
import { newTeammate } from "../team";
import { CALLUM } from "../voices";
import { photos } from "./files";
import { expect, test } from "./fixtures";
import { personCard, signIn } from "./steps";

/** Holds every photo the page asks Storage for until it's let go. */
async function holdPhotos(page: Page) {
  const held: Route[] = [];
  await page.route("**/storage/v1/object/sign/photos/**", (route) => {
    held.push(route);
  });
  return {
    count: () => held.length,
    letGo: () => Promise.all(held.map((route) => route.continue())),
  };
}

test("A screenshot waits for the photos in view, and isn't taken while one is on its way", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, ownName("Riverside Roofing"));
  await newPerson(id, {
    name: "Rivet the beaver",
    title: "Mascot",
    voice: CALLUM,
    photos: photos("rivet-front.png", "rivet-waving.png", "rivet-on-roof.png"),
  });
  const held = await holdPhotos(page);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const rivet = personCard(page, "Rivet the beaver");
  await expect(rivet.getByRole("figure")).toHaveCount(3);
  await expect.poll(held.count).toBe(3);
  await rivet.scrollIntoViewIfNeeded();

  // Rivet's photos are on their way: a screenshot now would show three blank tiles.
  await expect(shot("photos-on-their-way")).rejects.toThrow(
    /rivet-front\.png, rivet-waving\.png, rivet-on-roof\.png/,
  );

  await held.letGo();
  await shot("photos-arrived");
});
