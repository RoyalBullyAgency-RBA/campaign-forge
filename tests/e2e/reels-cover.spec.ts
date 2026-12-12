// A reel's Cover step: its picture, one of the client's Profile photos or an image uploaded for
// this reel, moved and zoomed inside the 9:16 frame, and kept by Looks good.
import type { Page } from "@playwright/test";

import { newClient } from "../clients";
import { newPerson } from "../people";
import { newObject } from "../reference-objects";
import { leonardo } from "../fakes/leonardo.ts";
import { generatedCosts, newReel, uploadedFor } from "../reels";
import { newTeammate, type Account } from "../team";
import { ERIC, SARAH } from "../voices";
import { scenes, pickFiles } from "./files";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

/** The parts of a reel's page a person looks at on its Cover step. */
function cover(page: Page) {
  const panel = page.getByRole("region", { name: "Reel steps" });
  const picture = panel.getByRole("region", { name: "Picture" });
  return {
    heading: panel.getByRole("heading", { level: 2 }),
    picture,
    photos: picture.getByRole("radiogroup", { name: "Image to use as the picture" }),
    // The picture in the 9:16 frame, which is dragged to move it and scrolled to zoom it.
    frame: panel.getByRole("slider", { name: /in the cover\. Drag to move it/ }),
    zoom: panel.getByRole("slider", { name: "Zoom", exact: true }),
    looksGood: panel.getByRole("button", { name: /Looks good/ }),
    history: picture.getByRole("radiogroup", { name: "Generated pictures" }),
    unsaved: panel.getByText("Unsaved changes", { exact: true }),
    steps: page.getByRole("navigation", { name: "Steps" }),
    soFar: page.getByRole("figure", { name: "The cover, no video yet" }),
    where: pageHeading(page).locator("xpath=following-sibling::*[1]"),
  };
}

/**
 * Presses the mouse on the middle of something, moves it by dx and dy in small steps, and lets go,
 * as a person drags. The mouse needs a place on the screen, so this reads where the thing is once
 * it's visible.
 */
async function dragBy(
  page: Page,
  thing: ReturnType<typeof cover>["frame"],
  dx: number,
  dy: number,
) {
  await expect(thing).toBeVisible();
  const box = await thing.boundingBox();
  if (!box) throw new Error("Nothing on the screen to drag");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
}

/**
 * Riverside Roofing with Dale and Marisol, the roof cricket, each with photos, and a reel whose
 * words were saved on Dec 5 and is on to its cover. The reel's address.
 */
async function riverside(owner: Account): Promise<{ client: string; reel: string }> {
  const client = await newClient(owner, "Riverside Roofing", {
    businessName: "Riverside Roofing",
    phone: "(555) 010-0144",
  });
  await newPerson(client, {
    name: "Dale Whitaker",
    title: "Owner",
    voice: ERIC,
    photos: scenes("dale-front.png", "dale-on-the-roof.png"),
  });
  await newPerson(client, {
    name: "Marisol Vega",
    title: "Office manager",
    voice: SARAH,
    photos: scenes("marisol-front.png"),
  });
  await newObject(client, "Roof cricket", scenes("cricket-front.png", "cricket-side.png"));
  const reel = await newReel(owner, client, {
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
  return { client, reel };
}

test("A teammate picks a Profile photo as the cover picture and moves and zooms it in the frame", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const { client, reel } = await riverside(owner);
  await page.goto(`/clients/${client}/reels/${reel}`);
  await signIn(page, owner);
  const c = cover(page);
  await expect(c.heading).toHaveText("2. Cover");
  await expect(page.getByText("Pick an image. Then drag and zoom it to fit.")).toBeVisible();
  await expect(c.photos.getByRole("radio")).toHaveCount(5);
  await expect(c.picture.getByRole("combobox", { name: "Whose photos" })).toHaveText("All (5)");
  await expect(c.looksGood).toBeDisabled();
  await shot("cover-step");

  // Searching finds Dale's photos by his name.
  await c.picture
    .getByRole("searchbox", { name: "Search: Image to use as the picture" })
    .fill("dale");
  await expect(c.photos.getByRole("radio")).toHaveCount(2);
  await c.photos.getByRole("radio", { name: "dale-front.png (Dale Whitaker)" }).click();
  await expect(
    c.photos.getByRole("radio", { name: "dale-front.png (Dale Whitaker)" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(c.frame).toHaveAccessibleName(/^dale-front\.png in the cover/);
  // A newly picked photo starts centred and filling the frame.
  await expect(c.zoom).toHaveValue("1");
  await expect(c.unsaved).toBeVisible();
  await shot("profile-photo-picked");

  // Scrolling over the picture zooms it.
  await c.frame.hover();
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await expect(c.zoom).toHaveValue("1.3");
  await shot("zoomed-in");

  // Dragging the picture moves it inside the frame.
  const picture = c.frame.locator("img");
  await expect(picture).toHaveAttribute("style", /object-position: 50% 50%/);
  await dragBy(page, c.frame, 70, 0);
  await expect(picture).not.toHaveAttribute("style", /object-position: 50% 50%/);
  await expect(c.zoom).toHaveValue("1.3");
  await shot("moved-in-frame");

  await c.looksGood.click();
  await expect(c.heading).toHaveText("3. Video");
  await expect(c.soFar).toBeVisible();
  await expect(c.where).toHaveText("Step 3 of 5: Video, to do · Last edited just now");
  await shot("cover-accepted");

  // The picked photo and how it sits are what's shown after a reload.
  await c.steps.getByRole("button", { name: /Cover$/ }).click();
  await expect(c.heading).toHaveText("2. Cover");
  await page.reload();
  await expect(c.frame).toHaveAccessibleName(/^dale-front\.png in the cover/);
  await expect(c.zoom).toHaveValue("1.3");
  await expect(picture).not.toHaveAttribute("style", /object-position: 50% 50%/);
  await expect(
    c.photos.getByRole("radio", { name: "dale-front.png (Dale Whitaker)" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(c.unsaved).toBeHidden();
});

test("A teammate uploads an image and uses it as the cover picture", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  const { client, reel } = await riverside(owner);
  const [before, elsewhere] = scenes("gutter-before.png", "hail-on-the-deck.png");
  if (!before || !elsewhere) throw new Error("Two scenes were asked for.");
  // One image uploaded for this reel earlier, and one for another of the client's reels.
  await uploadedFor(reel, before, new Date("2026-12-05T15:30:00Z"));
  const other = await newReel(owner, client, { at: new Date("2026-12-04T10:00:00Z") });
  await uploadedFor(other, elsewhere, new Date("2026-12-04T10:30:00Z"));
  await page.goto(`/clients/${client}/reels/${reel}`);
  await signIn(page, owner);
  const c = cover(page);
  await expect(c.heading).toHaveText("2. Cover");
  await expect(c.photos.getByRole("radio")).toHaveCount(6);
  await shot("cover-step");

  await pickFiles(
    page,
    c.picture.getByRole("button", { name: "Upload" }),
    scenes("porch-at-dusk.png"),
  );
  const uploaded = c.photos.getByRole("radio", {
    name: "porch-at-dusk.png (Uploaded for this reel)",
  });
  await expect(uploaded).toHaveAttribute("aria-checked", "true");
  await expect(c.frame).toHaveAccessibleName(/^porch-at-dusk\.png in the cover/);
  await expect(c.unsaved).toBeVisible();
  await uploaded.scrollIntoViewIfNeeded();
  await shot("upload-in-use");

  // The upload is one of this reel's photos from now on, under its own owner in Whose photos. The
  // other reel's upload isn't one of them.
  await c.picture.getByRole("combobox", { name: "Whose photos" }).click();
  await page.getByRole("option", { name: "Uploaded for this reel (2)" }).click();
  await expect(c.photos.getByRole("radio")).toHaveText([
    "Uploaded for this reel",
    "Uploaded for this reel",
  ]);
  await expect(
    c.photos.getByRole("radio", { name: "gutter-before.png (Uploaded for this reel)" }),
  ).toBeVisible();
  await shot("this-reels-uploads");

  await c.looksGood.click();
  await expect(c.heading).toHaveText("3. Video");
  await expect(c.soFar).toBeVisible();
  await shot("cover-accepted");

  // The upload is the cover after a reload too.
  await c.steps.getByRole("button", { name: /Cover$/ }).click();
  await expect(c.heading).toHaveText("2. Cover");
  await page.reload();
  await expect(c.frame).toHaveAccessibleName(/^porch-at-dusk\.png in the cover/);
  await expect(c.photos.getByRole("radio")).toHaveCount(7);
  await expect(c.photos.getByRole("radio", { name: /hail-on-the-deck\.png/ })).toHaveCount(0);
});

/** Riverside Roofing with Dale, who has four photos, and Marisol, with one. The client's id. */
async function riversideWithDale(owner: Account): Promise<string> {
  const client = await newClient(owner, "Riverside Roofing", {
    businessName: "Riverside Roofing",
    phone: "(555) 010-0144",
  });
  await newPerson(client, {
    name: "Dale Whitaker",
    title: "Owner",
    voice: ERIC,
    photos: scenes("dale-front.png", "dale-smiling.png", "dale-side.png", "dale-on-the-roof.png"),
  });
  await newPerson(client, {
    name: "Marisol Vega",
    title: "Office manager",
    voice: SARAH,
    photos: scenes("marisol-front.png"),
  });
  return client;
}

test("A teammate generates the cover picture from a prompt that mentions a person", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const client = await riversideWithDale(owner);
  // Leonardo makes Dale on his ladder, once it's let finish.
  leonardo.makes(...scenes("dale-on-the-ladder.png"));
  leonardo.holds();

  // A new reel, so the picture has never been made before.
  await page.goto(`/clients/${client}/reels`);
  await signIn(page, owner);
  await page.getByRole("button", { name: "New reel" }).click();
  const panel = page.getByRole("region", { name: "Reel steps" });
  await panel.getByRole("textbox", { name: "Title" }).fill("Gutter guards before winter");
  await panel.getByRole("textbox", { name: "Hook" }).fill("Are your gutters ready for ice?");
  await panel
    .getByRole("textbox", { name: "Post caption" })
    .fill("Gutter guards keep ice dams off your roof. Free check from Riverside Roofing.");
  await panel.getByRole("button", { name: /Looks good/ }).click();
  const c = cover(page);
  await expect(c.heading).toHaveText("2. Cover");

  await c.picture
    .getByRole("radiogroup", { name: "Where the picture comes from" })
    .getByRole("radio", { name: "Generate it" })
    .click();
  await expect(
    page.getByText("No picture yet. It shows here, 9:16, once it's made."),
  ).toBeVisible();
  await expect(c.picture.getByText("0 of 6 sent")).toBeVisible();
  await shot("generate-chosen");

  const prompt = c.picture.getByRole("textbox", { name: "Picture prompt" });
  await prompt.click();
  await page.keyboard.type("@Da");
  const people = page.getByRole("listbox", { name: "People and objects" });
  await expect(people.getByRole("option")).toHaveText([/Dale Whitaker\s*Person · 4 photos/]);
  await shot("mention-list");

  await page.keyboard.press("Enter");
  await page.keyboard.type(
    "stands on a ladder at the gutter of a two-story house, smiling at the camera, late afternoon light.",
  );
  await expect(people).toBeHidden();
  await expect(prompt.locator("[data-mention]")).toHaveText("Dale Whitaker");
  // Mentioning Dale sends his Profile photos, so the model knows what he looks like.
  await expect(c.picture.getByText("4 of 6 sent")).toBeVisible();
  await expect(
    c.picture.getByRole("checkbox", { name: /Dale Whitaker$/, checked: true }),
  ).toHaveCount(4);
  await shot("person-mentioned");

  await c.picture.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(c.picture.getByRole("button", { name: "Making the picture…" })).toBeDisabled();
  leonardo.finishes();
  await expect(c.frame).toHaveAccessibleName(/^Picture v1 in the cover/);
  await expect(c.picture.getByRole("button", { name: "Generate again" })).toBeVisible();
  await expect(c.history.getByRole("radio", { name: "Picture v1" })).toContainText("Generated");
  await expect(c.unsaved).toBeVisible();
  // Leonardo was asked once, on Nano Banana Pro at 768x1376, for Dale by his name, with his four
  // photos, each sent strongly.
  expect(leonardo.asked()).toEqual([
    {
      model: "gemini-image-2",
      prompt:
        "Dale Whitaker stands on a ladder at the gutter of a two-story house, smiling at the camera, late afternoon light.",
      width: 768,
      height: 1376,
      transparency: false,
      references: Array.from({ length: 4 }, () => ({
        photo: "reference.png",
        strength: "HIGH",
      })),
    },
  ]);
  await c.frame.scrollIntoViewIfNeeded();
  await shot("picture-generated");

  // The generated picture is zoomed like a photo, and kept by Looks good.
  await c.frame.focus();
  await page.keyboard.press("+");
  await expect(c.zoom).toHaveValue("1.1");
  await c.looksGood.click();
  await expect(c.heading).toHaveText("3. Video");
  await expect(c.soFar).toBeVisible();
  const reel = /\/reels\/([^/?]+)/.exec(page.url())?.[1] ?? "";
  // What it cost is kept, and shown nowhere.
  expect(await generatedCosts(reel)).toEqual([0.2093]);
  await expect(page.getByText(/0\.2093|\$0\.21/)).toHaveCount(0);

  // After a reload, the cover is the generated picture as it sat, made from the prompt shown.
  await c.steps.getByRole("button", { name: /Cover$/ }).click();
  await page.reload();
  await expect(c.frame).toHaveAccessibleName(/^Picture v1 in the cover/);
  await expect(c.zoom).toHaveValue("1.1");
  await expect(prompt.locator("[data-mention]")).toHaveText("Dale Whitaker");
  await expect(c.picture.getByText("4 of 6 sent")).toBeVisible();
});

test("A teammate whose picture Leonardo won't make is told why, and the cover stays as it was", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const { client, reel } = await riverside(owner);
  leonardo.makes();
  leonardo.refuses("Your prompt was flagged by our content moderation filter.");
  await page.goto(`/clients/${client}/reels/${reel}`);
  await signIn(page, owner);
  const c = cover(page);
  await c.photos.getByRole("radio", { name: "dale-front.png (Dale Whitaker)" }).click();
  await expect(c.frame).toHaveAccessibleName(/^dale-front\.png in the cover/);

  await c.picture.getByRole("radio", { name: "Generate it" }).click();
  const prompt = c.picture.getByRole("textbox", { name: "Picture prompt" });
  await prompt.click();
  // A name typed after an @ but never picked from the list is only words, and sends no photos.
  await page.keyboard.type("@Marisol");
  await page.keyboard.press("Escape");
  await page.keyboard.type(" waves from the porch.");
  await expect(prompt.locator("[data-mention]")).toHaveCount(0);
  await expect(c.picture.getByText("0 of 6 sent")).toBeVisible();
  await c.picture.getByRole("button", { name: "Generate", exact: true }).click();

  await expect(
    page.getByText("Your prompt was flagged by our content moderation filter."),
  ).toBeVisible();
  await expect(c.picture.getByRole("button", { name: "Generate", exact: true })).toBeEnabled();
  await expect(c.frame).toHaveAccessibleName(/^dale-front\.png in the cover/);
  await expect(c.history).toHaveCount(0);
  await shot("leonardo-refused");
  expect(leonardo.asked().map((ask) => [ask.prompt, ask.references.length])).toEqual([
    ["@Marisol waves from the porch.", 0],
  ]);
  expect(await generatedCosts(reel)).toEqual([]);
});
