// One client's Profile, past its business facts: its Brand, a logo for light backgrounds and one
// for dark, and its colours, each with its role; and its People, each with photos, a voice from
// the agency's ElevenLabs account, which is its fake here (tests/fakes/elevenlabs.ts), and how
// their name is said, or cloned from a recording once their consent is on file; and its Reference
// objects, things that appear and never speak, each with a name and photos and no voice.
import type { Locator, Page } from "@playwright/test";

import { newClient, setVoiceModel } from "../clients";
import { elevenLabs } from "../fakes/elevenlabs.ts";
import { newPerson } from "../people";
import { newObject } from "../reference-objects";
import { newTeammate, type Account } from "../team";
import { ACCOUNT, CALLUM, ERIC, SARAH, SOUTHERN } from "../voices";
import { expect, test } from "./fixtures";
import { heldReads } from "./held";
import { logos, notAnImage, notAudio, photos, pickFiles, recordings } from "./files";
import { objectRow, pageHeading, personCard, section, signIn, toasted } from "./steps";

/** What the Brand card lists once the journey below has saved it. */
const SAVED = [
  /^lakeview-logo-light\.png\s*Light$/,
  /^lakeview-logo-dark\.png\s*Dark$/,
  /^#0E7490\s*Main$/,
  /^#F97316\s*Accent$/,
];

test("An owner adds a light and a dark logo and colours with their roles to a client's brand", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = "Lakeview Plumbing";
  const id = await newClient(owner, name);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(new RegExp(`^${name}`));
  const brand = section(page, "Brand");
  await expect(brand.getByText("Not added", { exact: true })).toHaveCount(2);
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-empty");

  await brand.getByRole("button", { name: "Edit" }).click();
  await pickFiles(
    page,
    brand.getByRole("button", { name: "Add logo", exact: true }),
    logos("lakeview-logo-light.png", "lakeview-logo-dark.png"),
  );
  // The first logo picked is for light backgrounds and the next for dark, each until changed.
  await expect(
    brand.getByRole("combobox", { name: "Role for lakeview-logo-light.png" }),
  ).toHaveText("Light");
  await expect(brand.getByRole("combobox", { name: "Role for lakeview-logo-dark.png" })).toHaveText(
    "Dark",
  );
  // Each colour's fields are named by its place in the list, so two rows of the same colour
  // are still told apart.
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByRole("textbox", { name: "Color 1", exact: true }).fill("#0E7490");
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByRole("textbox", { name: "Color 2", exact: true }).fill("#0E7490");
  for (const role of ["Role for color 1", "Role for color 2"]) {
    await expect(brand.getByRole("textbox", { name: role, exact: true })).toHaveCount(1);
  }
  await brand.getByRole("textbox", { name: "Role for color 1", exact: true }).fill("Main");
  await brand.getByRole("textbox", { name: "Color 2", exact: true }).fill("#F97316");
  await brand.getByRole("textbox", { name: "Role for color 2", exact: true }).fill("Accent");
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-filled");

  await brand.getByRole("button", { name: "Save brand" }).click();
  await toasted(page, "Brand saved");
  await expect(brand.getByRole("listitem")).toHaveText(SAVED);
  // Each logo is the file that was picked, read back from where it's kept.
  await expect(brand.getByRole("img")).toHaveCount(2);
  for (const shade of ["light", "dark"]) {
    const logo = brand.getByRole("img", { name: `Logo for ${shade} backgrounds` });
    await expect(logo).toHaveJSProperty("naturalWidth", 96);
  }
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-saved");

  // It's all there when the Profile is loaded again.
  await page.reload();
  await expect(brand.getByRole("listitem")).toHaveText(SAVED);
  await expect(brand.getByRole("img")).toHaveCount(2);
  for (const shade of ["light", "dark"]) {
    const logo = brand.getByRole("img", { name: `Logo for ${shade} backgrounds` });
    await expect(logo).toHaveJSProperty("naturalWidth", 96);
  }
});

test("An owner who picks a file that isn't an image for a logo is told it isn't one", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, "Lakeview Plumbing");
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const brand = section(page, "Brand");
  await brand.getByRole("button", { name: "Edit" }).click();
  await pickFiles(page, brand.getByRole("button", { name: "Add logo", exact: true }), [
    notAnImage("price-list.pdf"),
  ]);
  await expect(brand.getByRole("alert")).toHaveText(
    "price-list.pdf isn't an image. A logo is a PNG, JPEG, WebP or SVG file.",
  );
  await expect(brand.getByRole("combobox", { name: /^Role for/ })).toHaveCount(0);
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("not-an-image");
});

/**
 * Riverside Roofing, ready for content, with Dale, Marisol and Rivet the beaver on it, and its roof
 * cricket and company truck. Marisol's name is said the way it's typed to sound; the others' are
 * read as written.
 */
async function riverside(owner: Account): Promise<{ id: string; name: string }> {
  const name = "Riverside Roofing";
  const id = await newClient(owner, name, {
    businessName: "Riverside Roofing & Gutters",
    phone: "(217) 555-0148",
  });
  await newPerson(id, {
    name: "Dale Whitaker",
    title: "Owner",
    voice: ERIC,
    photos: photos("dale-front.png", "dale-on-roof.png", "dale-profile.png"),
  });
  await newPerson(id, {
    name: "Marisol Vega",
    title: "Office manager",
    voice: SARAH,
    photos: photos("marisol-front.png", "marisol-three-quarter.png", "marisol-front-desk.png"),
    sayAs: "mar-ee-SOLE VAY-guh",
  });
  await newPerson(id, {
    name: "Rivet the beaver",
    title: "Mascot",
    voice: CALLUM,
    photos: photos("rivet-front.png", "rivet-waving.png", "rivet-on-roof.png"),
  });
  await newObject(id, "Roof cricket", photos("cricket-front.png", "cricket-side.png"));
  await newObject(id, "Company truck", photos("truck-front.png", "truck-side.png"));
  return { id, name };
}

/** Each photo on this card has loaded, from where it's kept. */
async function photosShown(card: Locator, count: number) {
  await expect(card.getByRole("figure")).toHaveCount(count);
  for (let at = 0; at < count; at += 1) {
    await expect(card.getByRole("figure").nth(at).getByRole("img")).toHaveJSProperty(
      "naturalWidth",
      96,
    );
  }
}

test("An owner adds a person with photos and picks their voice from the library after a preview", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const name = "Lakeview Plumbing";
  const id = await newClient(owner, name);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(new RegExp(`^${name}`));
  const people = section(page, "People");
  await expect(people).toContainText(
    "Add the people who appear or speak in this client's content.",
  );
  await people.getByRole("heading", { name: "People" }).scrollIntoViewIfNeeded();
  await shot("no-people-yet");

  await people.getByRole("button", { name: "Add person" }).click();
  const card = personCard(page, "New person");
  await card.getByRole("textbox", { name: "Name" }).fill("Nora Lindqvist");
  await card.getByRole("textbox", { name: "Title" }).fill("Owner");
  await pickFiles(
    page,
    card.getByRole("button", { name: "Add photos", exact: true }),
    photos("nora-front.png", "nora-side.png", "nora-at-work.png"),
  );
  await photosShown(card, 3);
  await card.scrollIntoViewIfNeeded();
  await shot("person-with-photos");

  await card.getByRole("button", { name: "Choose voice" }).click();
  const voices = page.getByRole("dialog", { name: "Choose a voice for Nora Lindqvist" });
  await expect(voices.getByRole("listitem")).toHaveCount(ACCOUNT.length);
  await voices
    .getByRole("group", { name: "Filter by kind" })
    .getByRole("button", { name: "From library" })
    .click();
  await voices.getByRole("textbox", { name: "Search voices" }).fill("southern");
  const pick = voices.getByRole("listitem").filter({ hasText: "Southern storyteller" });
  await expect(voices.getByRole("listitem")).toHaveCount(1);
  await expect(pick).toContainText("Southern US, male, old. Added from the Voice Library");
  const preview = pick.getByRole("button", { name: "Play preview of Southern storyteller" });
  await preview.click();
  // The browser played ElevenLabs' own preview of the voice, from where ElevenLabs keeps it, and
  // the button is on again once the sound has started.
  await expect.poll(() => elevenLabs.previewsPlayed()).toEqual([SOUTHERN.voice_id]);
  await expect(preview).toBeEnabled();
  await shot("library-voice-previewed");

  await pick.getByRole("button", { name: "Select" }).click();
  await expect(voices).toBeHidden();
  await toasted(page, "Southern storyteller chosen. Save Nora Lindqvist to keep it.");
  await expect(card).toContainText(/Southern storyteller\s*From library/);
  await expect(
    card.getByText("Chosen. It's linked to Nora Lindqvist when you save. Cancel drops it."),
  ).toBeVisible();
  await card.getByText("Southern storyteller").scrollIntoViewIfNeeded();
  await shot("voice-chosen");

  await card.getByRole("button", { name: "Add person" }).click();
  await toasted(page, "Person added");
  const nora = personCard(page, "Nora Lindqvist");
  await expect(nora).toContainText("Owner");
  await photosShown(nora, 3);
  await expect(nora).toContainText(/Southern storyteller\s*From library/);
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await nora.scrollIntoViewIfNeeded();
  await shot("person-added");

  // They're there when the Profile is loaded again, with their photos and their voice.
  await page.reload();
  await expect(nora).toContainText("Owner");
  await photosShown(nora, 3);
  await expect(nora).toContainText(/Southern storyteller\s*From library/);
});

test("An owner changes a person's voice from their card without opening the editor", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const rivet = personCard(page, "Rivet the beaver");
  await expect(rivet).toContainText(/Callum - Husky Trickster\s*Default/);
  await photosShown(rivet, 3);
  await rivet.scrollIntoViewIfNeeded();
  await shot("rivet-card");

  await rivet.getByRole("button", { name: "Change" }).click();
  const voices = page.getByRole("dialog", { name: "Choose a voice for Rivet the beaver" });
  await expect(voices.getByRole("listitem")).toHaveCount(ACCOUNT.length);
  await voices
    .getByRole("group", { name: "Filter by kind" })
    .getByRole("button", { name: "Designed" })
    .click();
  await expect(voices.getByRole("listitem")).toHaveCount(1);
  await shot("designed-voices");
  await voices
    .getByRole("listitem")
    .filter({ hasText: "Gruff contractor" })
    .getByRole("button", { name: "Select" })
    .click();

  await expect(voices).toBeHidden();
  await toasted(page, "Gruff contractor selected for Rivet the beaver");
  await expect(rivet).toContainText(/Gruff contractor\s*Designed/);
  // The card stayed as it was, never opened.
  await expect(rivet.getByRole("button", { name: "Edit" })).toBeVisible();
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await shot("voice-changed");

  // The voice changed from the card is the one there once the Profile is loaded again.
  await page.reload();
  await expect(rivet).toContainText(/Gruff contractor\s*Designed/);
  await expect(personCard(page, "Dale Whitaker")).toContainText(
    /Eric - Smooth, Trustworthy\s*Default/,
  );
});

/** A card's voice is this one, its name followed by its kind: "Bea (Riverside Roofing) Cloned". */
const voiceIs = (card: Locator, name: string, kind: string) =>
  expect(card).toContainText(
    new RegExp(`${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*${kind}`),
  );

test("An owner clones a person's voice from a recording once their consent is on file", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const { id, name } = await riverside(owner);
  const voice = `Marisol Vega (${name})`;
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await personCard(page, "Marisol Vega").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Marisol Vega");
  await card.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a voice for Marisol Vega" });
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  const clone = dialog.getByRole("button", { name: "Clone voice" });
  // The account's own voices, its clones, designed and library voices, each take a slot.
  await expect(dialog.getByText("4 of 30 voice slots used on the Creator plan.")).toBeVisible();
  await expect(clone).toBeDisabled();
  await shot("clone-form");

  await pickFiles(
    page,
    dialog.getByRole("button", { name: "Choose audio files" }),
    recordings("marisol-phone-call.wav"),
  );
  await expect(dialog.getByRole("list", { name: "Recordings" }).getByRole("listitem")).toHaveText([
    /^marisol-phone-call\.wav\s*0\.0 MB/,
  ]);
  // No consent on file yet: nothing is cloned.
  await expect(clone).toBeDisabled();
  await shot("recording-no-consent");

  await dialog
    .getByRole("checkbox", { name: "Marisol Vega agreed to have their voice cloned" })
    .check();
  await expect(dialog.getByRole("textbox", { name: "Voice name in ElevenLabs" })).toHaveValue(
    voice,
  );
  await expect(clone).toBeEnabled();
  await shot("consent-on-file");

  await clone.click();
  await expect(dialog).toBeHidden();
  await toasted(page, `${voice} chosen. Save Marisol Vega to keep it.`);
  // ElevenLabs made the clone from the recording picked, under the name given.
  const made = elevenLabs.cloned();
  expect(made).toEqual([
    {
      voice_id: expect.any(String),
      name: voice,
      files: ["marisol-phone-call.wav"],
      removeBackgroundNoise: false,
    },
  ]);
  await voiceIs(card, voice, "Cloned");
  await expect(
    card.getByText("Changed. It's linked to Marisol Vega when you save. Cancel drops it."),
  ).toBeVisible();
  // A new clone has no preview of ElevenLabs' own, so Preview reads a line in it.
  await card.getByRole("button", { name: `Play preview of ${voice}` }).click();
  await expect
    .poll(() => elevenLabs.spoken())
    .toEqual([
      {
        voice: made[0]?.voice_id,
        model: "eleven_v4",
        text: "Hello! This is how this voice sounds.",
      },
    ]);
  await card.getByText(voice).scrollIntoViewIfNeeded();
  await shot("clone-chosen");

  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  const marisol = personCard(page, "Marisol Vega");
  await voiceIs(marisol, voice, "Cloned");
  await marisol.scrollIntoViewIfNeeded();
  await shot("cloned-voice-saved");

  // The clone is her voice once the Profile is loaded again, and it reads her name. Whether
  // ElevenLabs has made a preview of it since isn't known here, so Preview doesn't say it's free.
  await page.reload();
  await voiceIs(marisol, voice, "Cloned");
  await expect(marisol.getByRole("button", { name: `Play preview of ${voice}` })).toHaveAttribute(
    "title",
    "Plays ElevenLabs' own preview of this voice, which is free, or reads a line in it if it has none, which uses a few credits.",
  );
  await marisol.getByRole("button", { name: "Hear it" }).click();
  await expect(marisol.getByText("Heard: This is mar-ee-SOLE VAY-guh.")).toBeVisible();
  await expect
    .poll(() => elevenLabs.spoken().at(-1))
    .toEqual({
      voice: made[0]?.voice_id,
      model: "eleven_v4",
      text: "This is mar-ee-SOLE VAY-guh.",
    });
});

test("An owner whose recording ElevenLabs refuses is told why and keeps the voice they had", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await personCard(page, "Marisol Vega").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Marisol Vega");
  await card.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a voice for Marisol Vega" });
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  await pickFiles(page, dialog.getByRole("button", { name: "Choose audio files" }), [
    notAudio("marisol-call-notes.mp3"),
  ]);
  await dialog
    .getByRole("checkbox", { name: "Marisol Vega agreed to have their voice cloned" })
    .check();
  await dialog.getByRole("button", { name: "Clone voice" }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "ElevenLabs didn't clone the voice: marisol-call-notes.mp3 couldn't be read as audio.",
  );
  expect(elevenLabs.cloned()).toEqual([]);
  await shot("recording-refused");

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  // She keeps the voice she had, and there's nothing new to save.
  await expect(card).toContainText(/Sarah - Mature, Reassuring, Confident\s*Default/);
  await expect(card.getByText(/It's linked to Marisol Vega when you save/)).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Save person" })).toBeDisabled();
  await card.getByText("Sarah - Mature, Reassuring, Confident").scrollIntoViewIfNeeded();
  await shot("voice-kept");
});

test("An owner whose clone ElevenLabs wants to verify is told it isn't usable yet and keeps the voice they had", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  elevenLabs.verifiesClones();
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  const voice = "Marisol Vega, office line";
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await personCard(page, "Marisol Vega").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Marisol Vega");
  await card.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a voice for Marisol Vega" });
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  await pickFiles(
    page,
    dialog.getByRole("button", { name: "Choose audio files" }),
    recordings("marisol-phone-call.wav"),
  );
  const consent = dialog.getByRole("checkbox", {
    name: "Marisol Vega agreed to have their voice cloned",
  });
  await consent.check();
  const name = dialog.getByRole("textbox", { name: "Voice name in ElevenLabs" });
  await name.fill(voice);

  // Looking at the voices to pick from and coming back leaves the form as it was filled in.
  await dialog.getByRole("tab", { name: "Pick a voice" }).click();
  await expect(dialog.getByRole("list", { name: "Voices" }).getByRole("listitem")).toHaveCount(
    ACCOUNT.length,
  );
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  await expect(consent).toBeChecked();
  await expect(dialog.getByRole("list", { name: "Recordings" }).getByRole("listitem")).toHaveText([
    /^marisol-phone-call\.wav/,
  ]);
  await expect(name).toHaveValue(voice);
  await expect(dialog.getByRole("button", { name: "Clone voice" })).toBeEnabled();
  await shot("clone-form-kept");

  await dialog.getByRole("button", { name: "Clone voice" }).click();
  await expect(dialog.getByRole("heading", { name: "Saved, but not usable yet" })).toBeFocused();
  await expect(dialog).toContainText(
    `ElevenLabs wants to verify “${voice}” before it can be used. It's in the account now. Once it's verified in ElevenLabs, you can select it here.`,
  );
  await expect(dialog.getByRole("link", { name: "Open ElevenLabs" })).toHaveAttribute(
    "href",
    "https://elevenlabs.io/app/voice-lab",
  );
  // ElevenLabs made the clone, and it takes a slot in the account.
  expect(elevenLabs.cloned().map((made) => made.name)).toEqual([voice]);
  await shot("clone-needs-verification");

  // It's listed with the account's voices, and can't be picked until it's verified.
  await dialog.getByRole("tab", { name: "Pick a voice" }).click();
  const clone = dialog.getByRole("listitem").filter({ hasText: voice });
  await expect(clone).toContainText("Needs verification");
  await expect(clone.getByRole("button", { name: "Select" })).toBeDisabled();
  await clone.scrollIntoViewIfNeeded();
  await shot("clone-awaiting-verification");

  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  await dialog
    .getByRole("tabpanel", { name: "Clone from a recording" })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(dialog).toBeHidden();
  // She keeps the voice she had, and there's nothing new to save.
  await expect(card).toContainText(/Sarah - Mature, Reassuring, Confident\s*Default/);
  await expect(card.getByText(/It's linked to Marisol Vega when you save/)).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Save person" })).toBeDisabled();
  await card.getByText("Sarah - Mature, Reassuring, Confident").scrollIntoViewIfNeeded();
  await shot("voice-kept-while-verifying");
});

test("An owner whose person's voice is gone from ElevenLabs is told so when they preview it", async ({
  page,
  shot,
}) => {
  // Dale's voice was deleted from the agency's ElevenLabs account after it was picked.
  elevenLabs.holds(ACCOUNT.filter((each) => each.voice_id !== ERIC.voice_id));
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const dale = personCard(page, "Dale Whitaker");
  await expect(dale).toContainText(/Eric - Smooth, Trustworthy\s*Default/);
  await dale.getByRole("button", { name: "Play preview of Eric - Smooth, Trustworthy" }).click();
  await toasted(page, "ElevenLabs no longer has this voice. Choose another.");
  await expect(page.getByText(/couldn't be reached/)).toHaveCount(0);
  expect(elevenLabs.spoken()).toEqual([]);
  await dale.scrollIntoViewIfNeeded();
  await shot("voice-gone-from-elevenlabs");
});

test("An owner removes a person from a client after being asked first", async ({ page, shot }) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const { id, name } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await personCard(page, "Rivet the beaver").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Rivet the beaver");
  const remove = card.getByRole("button", { name: "Remove person" });
  await photosShown(card, 3);
  await remove.scrollIntoViewIfNeeded();
  await shot("editing-rivet");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: "Remove Rivet the beaver?" });
  await expect(ask).toContainText(
    `This removes them and their photos from ${name}. Their voice stays in the ElevenLabs account.`,
  );
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep Rivet" }).click();
  await expect(ask).toBeHidden();
  await expect(card).toBeVisible();
  await remove.click();
  await ask.getByRole("button", { name: "Remove person" }).click();
  await toasted(page, "Rivet the beaver removed");
  await expect(personCard(page, "Rivet the beaver")).toHaveCount(0);
  const people = section(page, "People");
  await expect(people.getByRole("heading", { level: 3 })).toHaveText([
    "Dale Whitaker",
    "Marisol Vega",
  ]);
  const marisol = personCard(page, "Marisol Vega");
  await photosShown(marisol, 3);
  await marisol.scrollIntoViewIfNeeded();
  await shot("rivet-removed");

  // Gone once the Profile is loaded again, and the rest of it is as it was.
  await page.reload();
  await expect(people.getByRole("heading", { level: 3 })).toHaveText([
    "Dale Whitaker",
    "Marisol Vega",
  ]);
  await photosShown(personCard(page, "Dale Whitaker"), 3);
  await photosShown(marisol, 3);
  await expect(personCard(page, "Marisol Vega")).toContainText(
    /Sarah - Mature, Reassuring, Confident\s*Default/,
  );
  await expect(section(page, "Business")).toContainText("Riverside Roofing & Gutters");
  await expect(section(page, "Business")).toContainText("(217) 555-0148");
});

test("An owner hears how a name is said and types how it sounds when it is said wrong", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await personCard(page, "Dale Whitaker").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Dale Whitaker");
  const hear = card.getByRole("button", { name: "Hear it" });
  await expect(card.getByText("Eleven v4.", { exact: true })).toBeVisible();
  await expect(card.getByText("Said wrong?")).toBeVisible();
  // Where what's heard is said is on the page, empty, before anything is heard, so a screen
  // reader says the first line heard too.
  await expect(card.getByRole("status")).toHaveText("");
  await photosShown(card, 3);
  await hear.scrollIntoViewIfNeeded();
  await shot("before-hearing");

  await hear.click();
  // Dale's voice read his name, with the client's voice model.
  await expect
    .poll(() => elevenLabs.spoken())
    .toEqual([{ voice: ERIC.voice_id, model: "eleven_v4", text: "This is Dale Whitaker." }]);
  await expect(card.getByRole("status")).toHaveText("Heard: This is Dale Whitaker.");
  await expect(card.getByText("Said wrong?")).toBeVisible();
  await shot("heard-said-wrong");

  await card.getByRole("button", { name: "Type it the way it sounds" }).click();
  const sayAs = card.getByRole("textbox", { name: /Say it like/ });
  await expect(sayAs).toBeFocused();
  await sayAs.fill("dayl WIT-ih-ker");
  // Enter plays it, and saves nothing.
  await sayAs.press("Enter");
  await expect(card.getByText("Heard: This is dayl WIT-ih-ker.")).toBeVisible();
  await sayAs.fill("dayl WIT-uh-ker");
  await hear.click();
  await expect(card.getByText("Heard: This is dayl WIT-uh-ker.")).toBeVisible();
  await expect
    .poll(() => elevenLabs.spoken())
    .toEqual(
      ["This is Dale Whitaker.", "This is dayl WIT-ih-ker.", "This is dayl WIT-uh-ker."].map(
        (text) => ({ voice: ERIC.voice_id, model: "eleven_v4", text }),
      ),
    );
  await expect(card.getByText(/Tried:\s*dayl WIT-ih-ker/)).toBeVisible();
  // The same name in the same voice with the same model again is the take already read, played
  // again: ElevenLabs isn't asked, and no more credits are spent.
  await hear.click();
  await expect(card.getByRole("status")).toHaveText(
    "Heard: This is dayl WIT-uh-ker. Saved take, played again. No credits.",
  );
  expect(elevenLabs.spoken()).toHaveLength(3);
  await card.getByRole("status").scrollIntoViewIfNeeded();
  await shot("take-played-again");
  await expect(card.getByRole("button", { name: "Save person" })).toBeEnabled();
  await card.getByRole("button", { name: "Read it as written instead" }).scrollIntoViewIfNeeded();
  await shot("typed-how-it-sounds");

  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  const dale = personCard(page, "Dale Whitaker");
  await expect(dale).toContainText(/Said as\s*dayl WIT-uh-ker/);
  await expect(dale.getByText("Eleven v4.", { exact: true })).toBeVisible();
  await dale.getByText("Said as").scrollIntoViewIfNeeded();
  await shot("said-as-saved");

  // The respelling is what Hear it plays from now on, once the Profile is loaded again too.
  await page.reload();
  await expect(dale).toContainText(/Said as\s*dayl WIT-uh-ker/);
  await dale.getByRole("button", { name: "Hear it" }).click();
  await expect(dale.getByText("Heard: This is dayl WIT-uh-ker.")).toBeVisible();
  await expect
    .poll(() => elevenLabs.spoken().at(-1))
    .toEqual({ voice: ERIC.voice_id, model: "eleven_v4", text: "This is dayl WIT-uh-ker." });
});

test("An owner sets a name back to being read as written", async ({ page, shot }) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const marisol = personCard(page, "Marisol Vega");
  await expect(marisol).toContainText(/Said as\s*mar-ee-SOLE VAY-guh/);
  await photosShown(marisol, 3);
  await marisol.getByText("Said as").scrollIntoViewIfNeeded();
  await shot("said-as-respelling");

  await marisol.getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Marisol Vega");
  const sayAs = card.getByRole("textbox", { name: /Say it like/ });
  await expect(sayAs).toHaveValue("mar-ee-SOLE VAY-guh");
  await card.getByRole("button", { name: "Read it as written instead" }).click();
  await expect(sayAs).toHaveCount(0);
  const typeIt = card.getByRole("button", { name: "Type it the way it sounds" });
  await expect(typeIt).toBeVisible();
  await expect(card.getByRole("button", { name: "Save person" })).toBeEnabled();
  await typeIt.scrollIntoViewIfNeeded();
  await shot("read-as-written-chosen");

  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  await expect(marisol).toContainText(/Said as\s*Read as written\./);
  await marisol.getByText("Said as").scrollIntoViewIfNeeded();
  await shot("read-as-written-saved");

  // Hear it reads her name as it's written now.
  await marisol.getByRole("button", { name: "Hear it" }).click();
  await expect(marisol.getByText("Heard: This is Marisol Vega.")).toBeVisible();
  await expect
    .poll(() => elevenLabs.spoken())
    .toEqual([{ voice: SARAH.voice_id, model: "eleven_v4", text: "This is Marisol Vega." }]);

  // Once the client's Settings pick another voice model, Hear it uses that one.
  await setVoiceModel(id, "eleven_v3");
  await page.reload();
  await expect(marisol).toContainText(/Said as\s*Read as written\./);
  await expect(marisol.getByText("Eleven v3.", { exact: true })).toBeVisible();
  await marisol.getByRole("button", { name: "Hear it" }).click();
  await expect(marisol.getByText("Heard: This is Marisol Vega.")).toBeVisible();
  await expect
    .poll(() => elevenLabs.spoken().at(-1))
    .toEqual({ voice: SARAH.voice_id, model: "eleven_v3", text: "This is Marisol Vega." });
});

/** The names of the Reference objects a Profile shows, in order. */
const objectNames = (page: Page): Locator =>
  section(page, "Reference objects").getByRole("heading", { level: 3 });

test("An owner adds a reference object with photos and no voice", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const objects = section(page, "Reference objects");
  await expect(objectNames(page)).toHaveText(["Roof cricket", "Company truck"]);
  await photosShown(objectRow(page, "Company truck"), 2);
  await objects.getByRole("heading", { name: "Reference objects" }).scrollIntoViewIfNeeded();
  await shot("reference-objects");

  await objects.getByRole("button", { name: "Add object" }).click();
  const editor = objectRow(page, "New object");
  await editor.getByRole("textbox", { name: "Name" }).fill("Ladder rack");
  await pickFiles(
    page,
    editor.getByRole("button", { name: "Add photos", exact: true }),
    photos("ladder-rack-front.png", "ladder-rack-top.png"),
  );
  await photosShown(editor, 2);
  // An object has a name and photos, and nothing about a voice.
  await expect(objects.getByText(/Voice|Pronunciation/)).toHaveCount(0);
  await expect(objects.getByRole("button", { name: /Hear it|Change|Preview/ })).toHaveCount(0);
  await editor.scrollIntoViewIfNeeded();
  await shot("object-filled");

  await editor.getByRole("button", { name: "Add object" }).click();
  await toasted(page, "Ladder rack added");
  const rack = objectRow(page, "Ladder rack");
  await expect(objectNames(page)).toHaveText(["Roof cricket", "Company truck", "Ladder rack"]);
  await expect(rack).toContainText("2 photos");
  await photosShown(rack, 2);
  await expect(rack.getByRole("button")).toHaveText(["Edit"]);
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await rack.scrollIntoViewIfNeeded();
  await shot("object-added");

  // It's there once the Profile is loaded again, with the photos that were picked.
  await page.reload();
  await expect(objectNames(page)).toHaveText(["Roof cricket", "Company truck", "Ladder rack"]);
  await photosShown(rack, 2);
  await expect(rack.getByRole("img", { name: "ladder-rack-front.png" })).toBeVisible();
  await expect(rack.getByRole("img", { name: "ladder-rack-top.png" })).toBeVisible();
});

test("A reference object with no photos says 0 photos, and No photos yet where its photos go", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = "Lakeview Plumbing";
  const id = await newClient(owner, name);
  await newObject(id, "Yard sign", []);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const sign = objectRow(page, "Yard sign");
  await expect(sign).toHaveText(/^Yard sign\s*0 photos\s*No photos yet\.\s*Edit$/);
  await expect(sign.getByRole("figure")).toHaveCount(0);
  await sign.scrollIntoViewIfNeeded();
  await shot("object-without-photos");
});

test("An owner renames a reference object and removes one of its photos", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const cricket = objectRow(page, "Roof cricket");
  await expect(cricket).toContainText("2 photos");
  await photosShown(cricket, 2);
  await section(page, "Reference objects")
    .getByRole("heading", { name: "Reference objects" })
    .scrollIntoViewIfNeeded();
  await shot("objects");

  await cricket.getByRole("button", { name: "Edit" }).click();
  const editor = objectRow(page, "Editing Roof cricket");
  await editor.getByRole("textbox", { name: "Name" }).fill("Chimney cricket");
  await editor.getByRole("button", { name: "Remove cricket-side.png" }).click();
  await expect(editor.getByRole("button", { name: /^Remove / })).toHaveCount(1);
  await expect(editor.getByRole("img")).toHaveCount(1);
  await editor.getByRole("button", { name: "Add photos", exact: true }).scrollIntoViewIfNeeded();
  await shot("renamed-photo-removed");

  // The Profile is read again once it's saved, and that read is held: the editor stays open and
  // nothing is said until the page has the new name to show.
  const saving = (await heldReads(page))("Chimney cricket");
  const save = editor.getByRole("button", { name: "Save object" });
  await save.click();
  await saving.held;
  await expect(save).toBeDisabled();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);
  await expect(editor.getByRole("textbox", { name: "Name" })).toHaveValue("Chimney cricket");
  await shot("object-saving");
  saving.release();
  await toasted(page, "Chimney cricket saved");
  const renamed = objectRow(page, "Chimney cricket");
  await expect(objectNames(page)).toHaveText(["Chimney cricket", "Company truck"]);
  await expect(renamed).toContainText("1 photo");
  await photosShown(renamed, 1);
  await renamed.scrollIntoViewIfNeeded();
  await shot("object-saved");

  // The new name and the one photo kept are there once the Profile is loaded again.
  await page.reload();
  await expect(objectNames(page)).toHaveText(["Chimney cricket", "Company truck"]);
  await expect(renamed).toContainText("1 photo");
  await photosShown(renamed, 1);
  await expect(renamed.getByRole("img", { name: "cricket-front.png" })).toBeVisible();
  await photosShown(objectRow(page, "Company truck"), 2);
});

test("An owner deletes a reference object after being asked first", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  const { id } = await riverside(owner);
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await objectRow(page, "Company truck").getByRole("button", { name: "Edit" }).click();
  const editor = objectRow(page, "Editing Company truck");
  const remove = editor.getByRole("button", { name: "Delete object" });
  await photosShown(editor, 2);
  await remove.scrollIntoViewIfNeeded();
  await shot("editing-truck");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: "Delete Company truck?" });
  await expect(ask).toContainText("This removes the object and its 2 photos from this client.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep it" }).click();
  await expect(ask).toBeHidden();
  await expect(editor).toBeVisible();
  await remove.click();
  await ask.getByRole("button", { name: "Delete object" }).click();
  await toasted(page, "Company truck deleted");
  await expect(objectNames(page)).toHaveText(["Roof cricket"]);
  await photosShown(objectRow(page, "Roof cricket"), 2);
  await objectRow(page, "Roof cricket").scrollIntoViewIfNeeded();
  await shot("truck-deleted");

  // Gone once the Profile is loaded again, and the rest of it is as it was.
  await page.reload();
  await expect(objectNames(page)).toHaveText(["Roof cricket"]);
  await photosShown(objectRow(page, "Roof cricket"), 2);
  await expect(section(page, "People").getByRole("heading", { level: 3 })).toHaveText([
    "Dale Whitaker",
    "Marisol Vega",
    "Rivet the beaver",
  ]);
  await photosShown(personCard(page, "Rivet the beaver"), 3);
  await expect(section(page, "Business")).toContainText("Riverside Roofing & Gutters");
  await expect(section(page, "Business")).toContainText("(217) 555-0148");
});
