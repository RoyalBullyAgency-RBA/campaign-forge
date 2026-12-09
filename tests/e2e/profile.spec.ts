// One client's Profile: Brand, People (photos, voice, pronunciation) and Reference objects.
import { expect, images, personCard, pickFiles, profileSection, recording, section, test, toasted } from "./helpers";

test("An owner adds a light and a dark logo and colours with their roles to a client's brand", async ({ page, shot }) => {
  await page.goto("/v2/clients/lakeview-plumbing/profile");
  await profileSection(page, "Brand");
  const brand = section(page, "Brand");
  await expect(brand.getByText("Not added")).toHaveCount(2);
  await shot("brand-empty");

  await brand.getByRole("button", { name: "Edit" }).click();
  await pickFiles(page, brand.getByRole("button", { name: "Add logo", exact: true }).and(page.locator("button")), images("lakeview-logo-light.png", "lakeview-logo-dark.png"));
  await brand.getByRole("textbox", { name: "Label for lakeview-logo-light.png" }).fill("Light");
  await brand.getByRole("textbox", { name: "Label for lakeview-logo-dark.png" }).fill("Dark");
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByRole("textbox", { name: "Colors 1" }).fill("#0E7490");
  await brand.getByRole("textbox", { name: "Label for #0E7490" }).fill("Main");
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByRole("textbox", { name: "Colors 2" }).fill("#F97316");
  await brand.getByRole("textbox", { name: "Label for #F97316" }).fill("Accent");
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-filled");

  await brand.getByRole("button", { name: "Save brand" }).click();
  await toasted(page, "Brand saved");
  await expect(brand.getByRole("listitem")).toHaveText([
    /lakeview-logo-light\.png\s*Light/,
    /lakeview-logo-dark\.png\s*Dark/,
    /#0E7490\s*Main/,
    /#F97316\s*Accent/,
  ]);
  await brand.getByRole("heading", { name: "Brand" }).scrollIntoViewIfNeeded();
  await shot("brand-saved");
});

test("An owner adds a person with photos and picks their voice from the library after a preview", async ({ page, shot }) => {
  // ElevenLabs' preview of a voice, played from its own address. A short tone stands in for it.
  const previews: string[] = [];
  await page.route("https://storage.example/voices/**", async (route) => {
    previews.push(route.request().url());
    await route.fulfill({ contentType: "audio/wav", body: recording("preview.wav").buffer });
  });
  await page.goto("/v2/clients/lakeview-plumbing/profile");
  await profileSection(page, "People");
  const people = section(page, "People");
  await shot("no-people-yet");

  await people.getByRole("button", { name: "Add person" }).click();
  const card = personCard(page, "New person");
  await card.getByRole("textbox", { name: "Name" }).fill("Nora Lindqvist");
  await card.getByRole("textbox", { name: "Title" }).fill("Owner");
  await pickFiles(page, card.getByRole("button", { name: "Add photos", exact: true }), images("nora-front.png", "nora-side.png", "nora-at-work.png"));
  await expect(card.getByRole("figure")).toHaveCount(3);
  await card.scrollIntoViewIfNeeded();
  await shot("person-with-photos");

  await card.getByRole("button", { name: "Change" }).click();
  const voices = page.getByRole("dialog", { name: "Choose a voice for Nora Lindqvist" });
  await voices.getByRole("group", { name: "Filter by kind" }).getByRole("button", { name: "From library" }).click();
  await voices.getByRole("textbox", { name: "Search voices" }).fill("southern");
  const pick = voices.getByRole("listitem").filter({ hasText: "Southern storyteller" });
  await expect(voices.getByRole("listitem")).toHaveCount(1);
  await pick.getByRole("button", { name: "Play preview of Southern storyteller" }).click();
  await expect.poll(() => previews).toEqual(["https://storage.example/voices/s1Lu8FqB3wTn7GzK5cYo/preview.mp3"]);
  await shot("library-voice-previewed");

  await pick.getByRole("button", { name: "Select" }).click();
  await expect(voices).toBeHidden();
  await toasted(page, "Southern storyteller chosen. Save Nora Lindqvist to keep it.");
  await expect(card.getByText("Changed. It's linked to Nora Lindqvist when you save. Cancel drops it.")).toBeVisible();
  await card.getByText("Southern storyteller").scrollIntoViewIfNeeded();
  await shot("voice-chosen");

  await card.getByRole("button", { name: "Add person" }).click();
  await toasted(page, "Person added");
  const nora = personCard(page, "Nora Lindqvist");
  await expect(nora).toContainText("Owner");
  await expect(nora.getByRole("figure")).toHaveCount(3);
  await expect(nora).toContainText(/Southern storyteller\s*From library/);
  await nora.scrollIntoViewIfNeeded();
  await shot("person-added");
});

test("An owner clones a person's voice from a recording once their consent is on file", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "People");
  await personCard(page, "Marisol Vega").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Marisol Vega");
  await card.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "Choose a voice for Marisol Vega" });
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  const clone = dialog.getByRole("button", { name: "Clone voice" });
  await expect(dialog.getByText("12 of 30 voice slots used on the Creator plan.")).toBeVisible();
  await expect(clone).toBeDisabled();
  await shot("clone-form");

  await pickFiles(page, dialog.getByRole("button", { name: "Choose audio files" }), [recording("marisol-phone-call.wav")]);
  await expect(dialog.getByText("marisol-phone-call.wav")).toBeVisible();
  // No consent on file yet: nothing is cloned.
  await expect(clone).toBeDisabled();
  await shot("recording-no-consent");

  await dialog.getByRole("checkbox").check();
  await expect(dialog.getByRole("textbox", { name: "Voice name in ElevenLabs" })).toHaveValue("Marisol Vega (Riverside Roofing)");
  await expect(clone).toBeEnabled();
  await shot("consent-on-file");

  await clone.click();
  await expect(dialog.getByText("Cloning Marisol Vega's voice")).toBeVisible();
  await expect(dialog).toBeHidden();
  await toasted(page, "Marisol Vega (Riverside Roofing) chosen. Save Marisol Vega to keep it.");
  await card.getByText("Marisol Vega (Riverside Roofing)").scrollIntoViewIfNeeded();
  await shot("clone-chosen");

  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  const marisol = personCard(page, "Marisol Vega");
  await expect(marisol).toContainText(/Marisol Vega \(Riverside Roofing\)\s*Cloned/);
  await marisol.scrollIntoViewIfNeeded();
  await shot("cloned-voice-saved");
});

test("An owner hears how a name is said and types how it sounds when it is said wrong", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "People");
  await personCard(page, "Dale Whitaker").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Dale Whitaker");
  const hear = card.getByRole("button", { name: "Hear it" });
  await expect(card.getByText("Eleven v4.")).toBeVisible();
  await hear.scrollIntoViewIfNeeded();
  await shot("before-hearing");

  await hear.click();
  // There's no ElevenLabs key in this run, so the prototype plays the browser's own voice and says so.
  await expect(card.getByText("No ElevenLabs key on this machine, so this was your browser's voice.")).toBeVisible();
  await expect(card.getByText("Said wrong?")).toBeVisible();
  await shot("heard-said-wrong");

  await card.getByRole("button", { name: "Type it the way it sounds" }).click();
  const sayAs = card.getByRole("textbox", { name: /Say it like/ });
  const heard = card.getByText("No ElevenLabs key on this machine, so this was your browser's voice.");
  await sayAs.fill("dayl WIT-ih-ker");
  await sayAs.press("Enter");
  await expect(hear).toBeEnabled();
  await expect(heard).toBeVisible();
  await sayAs.fill("dayl WIT-uh-ker");
  await hear.click();
  await expect(hear).toBeEnabled();
  await expect(heard).toBeVisible();
  await expect(card.getByText(/Tried:\s*dayl WIT-ih-ker/)).toBeVisible();
  await shot("typed-how-it-sounds");

  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  const dale = personCard(page, "Dale Whitaker");
  await expect(dale).toContainText(/Said as\s*dayl WIT-uh-ker/);
  await dale.getByText("Said as").scrollIntoViewIfNeeded();
  await shot("said-as-saved");
});

test("An owner adds a reference object with photos and no voice", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "Reference objects");
  const objects = section(page, "Reference objects");
  await shot("reference-objects");

  await objects.getByRole("button", { name: "Add object" }).click();
  await objects.getByRole("textbox", { name: "Name" }).fill("Ladder rack");
  await pickFiles(page, objects.getByRole("button", { name: "Add photos", exact: true }), images("ladder-rack-front.png", "ladder-rack-top.png"));
  await expect(objects.getByRole("figure")).toHaveCount(6);
  // An object has a name and photos, and nothing about a voice.
  await expect(objects.getByText("Voice", { exact: true })).toHaveCount(0);
  await expect(objects.getByRole("button", { name: /Hear it|Change|Preview/ })).toHaveCount(0);
  await objects.getByText("New object").scrollIntoViewIfNeeded();
  await shot("object-filled");

  await objects.getByRole("button", { name: "Add object" }).last().click();
  const row = objects.locator(".divide-y > div").filter({ hasText: "Ladder rack" });
  await expect(row).toContainText("2 photos");
  await expect(row.getByRole("figure")).toHaveCount(2);
  await expect(row.getByRole("button")).toHaveText(["Edit"]);
  await row.scrollIntoViewIfNeeded();
  await shot("object-added");
});

test("An owner changes a person's voice from their card without opening the editor", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "People");
  const rivet = personCard(page, "Rivet the beaver");
  await expect(rivet).toContainText(/Callum - Husky Trickster\s*Default/);
  await rivet.scrollIntoViewIfNeeded();
  await shot("rivet-card");

  await rivet.getByRole("button", { name: "Change" }).click();
  const voices = page.getByRole("dialog", { name: "Choose a voice for Rivet the beaver" });
  await voices.getByRole("group", { name: "Filter by kind" }).getByRole("button", { name: "Designed" }).click();
  await expect(voices.getByRole("listitem")).toHaveCount(1);
  await shot("designed-voices");
  await voices.getByRole("listitem").filter({ hasText: "Gruff contractor" }).getByRole("button", { name: "Select" }).click();

  await expect(voices).toBeHidden();
  await toasted(page, "Gruff contractor selected for Rivet the beaver");
  await expect(rivet).toContainText(/Gruff contractor\s*Designed/);
  await expect(rivet.getByRole("button", { name: "Edit" })).toBeVisible();
  await shot("voice-changed");
});

test("An owner sets a name back to being read as written", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "People");
  const marisol = personCard(page, "Marisol Vega");
  await expect(marisol).toContainText(/Said as\s*mar-ee-SOLE VAY-guh/);
  await marisol.getByText("Said as").scrollIntoViewIfNeeded();
  await shot("said-as-respelling");

  await marisol.getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Marisol Vega");
  await expect(card.getByRole("textbox", { name: /Say it like/ })).toHaveValue("mar-ee-SOLE VAY-guh");
  await card.getByRole("button", { name: "Read it as written instead" }).click();
  await expect(card.getByRole("textbox", { name: /Say it like/ })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Type it the way it sounds" })).toBeVisible();
  await card.getByRole("button", { name: "Type it the way it sounds" }).scrollIntoViewIfNeeded();
  await shot("read-as-written-chosen");

  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  await expect(personCard(page, "Marisol Vega")).toContainText(/Said as\s*Read as written\./);
  await personCard(page, "Marisol Vega").getByText("Said as").scrollIntoViewIfNeeded();
  await shot("read-as-written-saved");
});

test("An owner removes a person from a client after being asked first", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "People");
  await personCard(page, "Rivet the beaver").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Rivet the beaver");
  const remove = card.getByRole("button", { name: "Remove person" });
  await remove.scrollIntoViewIfNeeded();
  await shot("editing-rivet");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: "Remove Rivet the beaver?" });
  await expect(ask).toContainText("Their voice stays in the ElevenLabs account.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep Rivet" }).click();
  await expect(ask).toBeHidden();
  await expect(card).toBeVisible();
  await remove.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove person" }).click();
  await expect(personCard(page, "Rivet the beaver")).toHaveCount(0);
  await expect(section(page, "People").getByRole("heading", { level: 3 })).toHaveText(["Dale Whitaker", "Marisol Vega"]);
  await section(page, "People").getByRole("heading", { level: 3, name: "Marisol Vega" }).scrollIntoViewIfNeeded();
  await shot("rivet-removed");
});

test("An owner renames a reference object and removes one of its photos", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "Reference objects");
  const objects = section(page, "Reference objects");
  const cricket = objects.locator(".divide-y > div").filter({ hasText: "Roof cricket" });
  await expect(cricket).toContainText("2 photos");
  await shot("objects");

  await cricket.getByRole("button", { name: "Edit" }).click();
  await expect(objects.getByText("Editing Roof cricket")).toBeVisible();
  await objects.getByRole("textbox", { name: "Name" }).fill("Chimney cricket");
  await objects.getByRole("button", { name: "Remove cricket-side.jpg" }).click();
  await expect(objects.getByRole("button", { name: /^Remove / })).toHaveCount(1);
  await objects.getByRole("button", { name: "Add photos", exact: true }).scrollIntoViewIfNeeded();
  await shot("renamed-photo-removed");

  await objects.getByRole("button", { name: "Save object" }).click();
  const renamed = objects.locator(".divide-y > div").filter({ hasText: "Chimney cricket" });
  await expect(renamed).toContainText("1 photo");
  await expect(renamed.getByRole("figure")).toHaveCount(1);
  await expect(objects.getByText("Roof cricket", { exact: true })).toHaveCount(0);
  await shot("object-saved");
});

test("An owner deletes a reference object after being asked first", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  await profileSection(page, "Reference objects");
  const objects = section(page, "Reference objects");
  const truck = objects.locator(".divide-y > div").filter({ hasText: "Company truck" });
  await truck.getByRole("button", { name: "Edit" }).click();
  const remove = objects.getByRole("button", { name: "Delete object" });
  await remove.scrollIntoViewIfNeeded();
  await shot("editing-truck");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: "Delete Company truck?" });
  await expect(ask).toContainText("This removes the object and its 2 photos from this client.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Delete object" }).click();
  await expect(objects.getByText("Company truck", { exact: true })).toHaveCount(0);
  await expect(objects.getByText("Roof cricket", { exact: true })).toBeVisible();
  await shot("truck-deleted");
});
