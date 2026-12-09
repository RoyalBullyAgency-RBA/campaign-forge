// A client from creation to deletion, the way the team uses it.
import {
  expect,
  expectLoaded,
  fakeRequests,
  newClient,
  resetFake,
  signIn,
  test,
  toasted,
  unique,
} from "./helpers";

const fixture = (name: string) => `tests/fixtures/${name}`;

test("an owner adds a client and makes it ready with its name and a phone", async ({
  page,
  shot,
}) => {
  const name = unique("Riverside Roofing");

  await signIn(page, "owner");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await shot("dashboard");

  // New client, from the switcher.
  await page.getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("button", { name: "New client" }).click();
  await page.getByLabel("Client name").fill(name);
  await shot("new-client");
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page).toHaveURL(/\/clients\/[^/]+\/profile/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Needs name and phone", exact: true })).toBeVisible();
  await shot("not-ready");

  // Business: the name in content and a phone make it ready.
  const business = page.locator("#business");
  await business.getByRole("button", { name: "Edit" }).click();
  await business.getByLabel("Name in content", { exact: true }).fill("Riverside Roofing");
  await business.getByRole("button", { name: "Add phone" }).click();
  await business.getByLabel("Phones 1", { exact: true }).fill("(555) 010-0101");
  await business.getByLabel("Label for (555) 010-0101").fill("Google");
  await business.getByRole("button", { name: "Add city" }).click();
  await business.getByLabel("Cities served 1", { exact: true }).fill("Springfield");
  await business.getByRole("button", { name: "Mark not sure" }).last().click();
  await business.getByLabel("Not sure: note").fill("They might have stopped serving it");
  await shot("business-editing");
  await business.getByRole("button", { name: "Save business" }).click();
  await expect(page.getByText("Ready", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1 not sure").first()).toBeVisible();
  await expect(business.getByText("(555) 010-0101")).toBeVisible();
  await shot("ready");

  // It survives a reload.
  await page.reload();
  await expect(page.locator("#business").getByText("Springfield")).toBeVisible();
});

test("two people edit the same card: the second is told, and the first one's change stays", async ({
  page,
  browser,
  shot,
}) => {
  const name = unique("Twin Pines Dental");
  await signIn(page, "owner");
  await newClient(page, name);

  // A teammate opens the same client in a browser of their own.
  const teammate = await (await browser.newContext()).newPage();
  await signIn(teammate, "member");
  await teammate.goto(new URL(page.url()).pathname);
  await expect(teammate.getByRole("heading", { name, level: 1 })).toBeVisible();

  // Both open Business and type a different name.
  const mine = page.locator("#business");
  const theirs = teammate.locator("#business");
  await mine.getByRole("button", { name: "Edit" }).click();
  await theirs.getByRole("button", { name: "Edit" }).click();
  await mine.getByLabel("Name in content", { exact: true }).fill("Twin Pines Dental");
  await theirs.getByLabel("Name in content", { exact: true }).fill("Twin Pines Family Dentistry");

  // The owner saves first.
  await mine.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await shot("first-save");

  // The teammate's save is refused, with what they typed still in front of them.
  await theirs.getByRole("button", { name: "Save business" }).click();
  await toasted(teammate, /Someone else changed this while you were editing/);
  await expect(theirs.getByLabel("Name in content", { exact: true })).toHaveValue(
    "Twin Pines Family Dentistry",
  );
  await shot("second-save-refused", teammate);

  // After a reload they see the owner's change, and can make theirs on top of it.
  await teammate.reload();
  await expect(theirs.getByText("Twin Pines Dental", { exact: true })).toBeVisible();
  await theirs.getByRole("button", { name: "Edit" }).click();
  await theirs.getByLabel("Name in content", { exact: true }).fill("Twin Pines Family Dentistry");
  await theirs.getByRole("button", { name: "Save business" }).click();
  await toasted(teammate, "Business saved");
  await expect(theirs.getByText("Twin Pines Family Dentistry", { exact: true })).toBeVisible();
  await shot("saved-after-reload", teammate);
});

test("a logo and a color show on the client's brand", async ({ page, shot }) => {
  await signIn(page, "owner");
  await newClient(page, unique("Brand Test"));

  const brand = page.locator("#brand");
  await brand.getByRole("button", { name: "Edit" }).click();
  await brand.getByLabel("Add logo").setInputFiles(fixture("logo.png"));
  await brand.getByLabel("Label for logo.png").fill("Dark");
  await brand.getByRole("button", { name: "Add color" }).click();
  await brand.getByLabel("Colors 1", { exact: true }).fill("#1e3a8a");
  await brand.getByRole("button", { name: "Save brand" }).click();
  await expect(brand.getByText("#1E3A8A")).toBeVisible();
  await expect(brand.getByRole("listitem").filter({ hasText: "logo.png" })).toContainText("Dark");
  await expectLoaded(brand.locator("img").first());
  await shot("brand");
});

test("a person gets a photo and a voice: one picked, heard, then cloned from a recording", async ({
  page,
  shot,
}) => {
  await resetFake();
  const name = unique("Voice Test");
  await signIn(page, "owner");
  await newClient(page, name);

  // A person with a photo.
  const people = page.locator("#people");
  await people.getByRole("button", { name: "Add person" }).click();
  await people.getByLabel("Name", { exact: true }).fill("Dale Whitaker");
  await people.getByLabel("Title").fill("Owner");
  await people.getByLabel("Add photos of Dale Whitaker").setInputFiles(fixture("photo.jpg"));
  await people.getByRole("button", { name: "Add person" }).last().click();
  await toasted(page, "Person added");
  await expectLoaded(people.getByRole("img", { name: "photo.jpg" }));

  // Their voice: pick one, hear the intro line, then clone their own.
  await people.getByRole("button", { name: "Edit" }).click();
  await people.getByRole("button", { name: "Choose voice" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Choose a voice for Dale Whitaker")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Select Harlan" })).toBeVisible();
  await shot("voices");
  await dialog.getByRole("button", { name: "Select Harlan" }).click();
  await toasted(page, "Harlan selected for Dale Whitaker");
  await people.getByLabel("Sounds like").fill("Dayl WIT-ay-ker");
  await people.getByRole("button", { name: "Hear it" }).click();
  await expect(people.getByRole("button", { name: "Try again" })).toBeEnabled();
  const spoken = (await fakeRequests()).filter((r) => r.path.startsWith("/v1/text-to-speech/"));
  expect(spoken).toHaveLength(1);
  expect(JSON.stringify(spoken[0]?.body)).toContain("Dayl WIT-ay-ker");

  await people.getByRole("button", { name: "Change" }).click();
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  await dialog.getByText("Dale Whitaker agreed to have their voice cloned").click();
  await dialog.getByLabel("Audio files").setInputFiles(fixture("recording.mp3"));
  await shot("clone");
  await dialog.getByRole("button", { name: "Clone voice" }).click();
  await toasted(page, "Voice cloned and selected for Dale Whitaker");
  await people.getByRole("button", { name: "Save person" }).click();
  await toasted(page, "Person saved");
  await expect(people.getByText(`Dale Whitaker (${name})`)).toBeVisible();
  await shot("person");

  // They survive a reload.
  await page.reload();
  await expect(page.locator("#people").getByText("Dale Whitaker", { exact: true })).toBeVisible();
});

test("a reference object keeps its photos, and the section list follows the page", async ({
  page,
  shot,
}) => {
  await signIn(page, "owner");
  await newClient(page, unique("Objects Test"));

  const objects = page.locator("#objects");
  await objects.getByRole("button", { name: "Add object" }).click();
  await objects.getByLabel("Name", { exact: true }).fill("Roof cricket");
  await objects.getByLabel("Add photos of Roof cricket").setInputFiles(fixture("photo.jpg"));
  await objects.getByRole("button", { name: "Add object" }).last().click();
  await toasted(page, "Object added");
  await expect(objects.getByText("Roof cricket", { exact: true })).toBeVisible();
  await expectLoaded(objects.getByRole("img", { name: "photo.jpg" }));
  await shot("objects");

  // The section list follows the page: a click jumps there and stays, scrolling moves it along.
  const sections = page.getByRole("navigation", { name: "Profile sections" });
  await sections.getByRole("link", { name: /^Business/ }).click();
  await expect(sections.getByRole("link", { name: /^Business/ })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await sections.getByRole("link", { name: /^Reference objects/ }).click();
  await expect(sections.getByRole("link", { name: /^Reference objects/ })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await expect(page).toHaveURL(/#objects$/);
  await shot("jumped-to-objects");
  await page.locator("[data-profile-scroll]").hover();
  await page.mouse.wheel(0, -20_000);
  await expect(sections.getByRole("link", { name: /^Business/ })).toHaveAttribute(
    "aria-current",
    "location",
  );
  await expect(page).toHaveURL(/#business$/);
});

test("an owner renames a client, then deletes it and what it holds", async ({ page, shot }) => {
  const name = unique("Delete Test");
  await signIn(page, "owner");
  await newClient(page, name);

  const people = page.locator("#people");
  await people.getByRole("button", { name: "Add person" }).click();
  await people.getByLabel("Name", { exact: true }).fill("Dale Whitaker");
  await people.getByRole("button", { name: "Add person" }).last().click();
  await toasted(page, "Person added");
  const objects = page.locator("#objects");
  await objects.getByRole("button", { name: "Add object" }).click();
  await objects.getByLabel("Name", { exact: true }).fill("Roof cricket");
  await objects.getByRole("button", { name: "Add object" }).last().click();
  await toasted(page, "Object added");

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Settings" })
    .click();
  const renamed = `${name} LLC`;
  await page.getByLabel("Internal name").fill(renamed);
  await page.getByRole("button", { name: "Rename client" }).click();
  await toasted(page, "Client renamed");
  await expect(page.getByRole("heading", { name: renamed, level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Delete client" }).click();
  await expect(page.getByText("1 person and 1 reference object")).toBeVisible();
  await shot("delete");
  await page.getByRole("button", { name: `Delete ${renamed}` }).click();
  await toasted(page, `${renamed} deleted`);
  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.getByText(renamed)).toHaveCount(0);
  await shot("clients");
});

test("a refused clone says why and lets you try again", async ({ page, shot }) => {
  await resetFake();
  await signIn(page, "owner");
  await page.getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("button", { name: "New client" }).click();
  await page.getByLabel("Client name").fill(unique("Library Test"));
  await page.getByRole("button", { name: "Create client" }).click();
  const people = page.locator("#people");
  await people.getByRole("button", { name: "Add person" }).click();
  await people.getByLabel("Name", { exact: true }).fill("Sam");
  await people.getByRole("button", { name: "Add person" }).last().click();
  await toasted(page, "Person added");
  await people.getByRole("button", { name: "Edit" }).click();
  await people.getByRole("button", { name: "Choose voice" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Clone from a recording" }).click();
  await dialog.getByText("Sam agreed to have their voice cloned").click();
  await dialog.getByLabel("Audio files").setInputFiles(fixture("recording.mp3"));
  await dialog.getByLabel("Voice name in ElevenLabs").fill("Sam library copy");
  await dialog.getByRole("button", { name: "Clone voice" }).click();
  await expect(dialog.getByText("ElevenLabs didn't clone this recording")).toBeVisible();
  await expect(dialog.getByText(/too similar to a protected voice/)).toBeVisible();
  await shot("clone-refused");
});

test("removing a person or an object leaves the rest of the profile editable", async ({
  page,
  shot,
}) => {
  await signIn(page, "owner");
  await page.getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("button", { name: "New client" }).click();
  await page.getByLabel("Client name").fill(unique("Removal Test"));
  await page.getByRole("button", { name: "Create client" }).click();

  const people = page.locator("#people");
  await people.getByRole("button", { name: "Add person" }).click();
  await people.getByLabel("Name", { exact: true }).fill("Pat");
  await people.getByRole("button", { name: "Add person" }).last().click();
  await toasted(page, "Person added");
  await people.getByRole("button", { name: "Edit" }).click();
  await people.getByRole("button", { name: "Remove person" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove person" }).click();
  await expect(people.getByText("Pat", { exact: true })).toHaveCount(0);

  const objects = page.locator("#objects");
  await objects.getByRole("button", { name: "Add object" }).click();
  await objects.getByLabel("Name", { exact: true }).fill("Ridge vent");
  await objects.getByRole("button", { name: "Add object" }).last().click();
  await toasted(page, "Object added");
  await objects.getByRole("button", { name: "Edit" }).click();
  await objects.getByRole("button", { name: "Delete object" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete object" }).click();
  await expect(objects.getByText("Ridge vent", { exact: true })).toHaveCount(0);

  // Nothing is left half-edited: every Edit and Add button works again.
  await expect(people.getByRole("button", { name: "Add person" })).toBeEnabled();
  await expect(objects.getByRole("button", { name: "Add object" })).toBeEnabled();
  await expect(page.locator("#business").getByRole("button", { name: "Edit" })).toBeEnabled();
  await shot("after-removing");
});
