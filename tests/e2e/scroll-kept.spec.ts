// A Profile reloaded is where it was left: the address keeps the card that's open, and the page
// keeps how far down it was, even when the page is left before the browser has told it of the
// scroll that got there, as Playwright's click does, or a focus followed at once by a navigation
// (src/lib/scroll-place.ts). A save read while the person scrolls leaves them there, for Back and
// a reload too.
import { newClient } from "../clients";
import { newPerson } from "../people";
import { newTeammate } from "../team";
import { CALLUM, ERIC } from "../voices";
import { expect, test } from "./fixtures";
import { pageHeading, personCard, section, signIn } from "./steps";

test("An owner who opens a person's editor far down a Profile and reloads finds it where they left it", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, "Riverside Roofing");
  await newPerson(id, { name: "Dale Whitaker", title: "Owner", voice: ERIC });
  await newPerson(id, { name: "Rivet the beaver", title: "Mascot", voice: CALLUM });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(/^Riverside Roofing/);

  // Rivet's Edit is below the fold: the click scrolls down to it first.
  await personCard(page, "Rivet the beaver").getByRole("button", { name: "Edit" }).click();
  const editing = personCard(page, "Editing Rivet the beaver");
  await expect(editing.getByRole("textbox", { name: "Title" })).toHaveValue("Mascot");

  await page.reload();
  // Once the page can be used, the router has put it where it was.
  await expect(editing.getByRole("button", { name: "Cancel" })).toBeEnabled();
  await expect(editing.getByRole("heading", { name: "Editing Rivet the beaver" })).toBeInViewport();
  await shot("editor-kept-after-reload");
});

test("An owner who scrolls while a person is being saved stays where they scrolled when it's saved", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, "Riverside Roofing");
  await newPerson(id, { name: "Dale Whitaker", title: "Owner", voice: ERIC });
  await newPerson(id, { name: "Rivet the beaver", title: "Mascot", voice: CALLUM });
  // Once Save is pressed, what the Profile reads again waits until the person has scrolled, as it
  // would on a slow connection while they read on.
  let saving = false;
  let reading!: () => void;
  const readsAgain = new Promise<void>((resolve) => (reading = resolve));
  let scrolled!: () => void;
  const hasScrolled = new Promise<void>((resolve) => (scrolled = resolve));
  await page.route(/\/_serverFn\//, async (route) => {
    if (saving && route.request().method() === "GET") {
      reading();
      await hasScrolled;
    }
    await route.continue();
  });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await personCard(page, "Rivet the beaver").getByRole("button", { name: "Edit" }).click();
  const editing = personCard(page, "Editing Rivet the beaver");
  await editing.getByRole("textbox", { name: "Title" }).fill("Mascot, since 1998");
  // They look the card over to its end before saving, which brings its last line into view.
  await editing.scrollIntoViewIfNeeded();

  saving = true;
  await editing.getByRole("button", { name: "Save person" }).click();
  // It's saved, and the Profile has begun reading itself again.
  await readsAgain;
  const business = page.getByRole("heading", { level: 2, name: "Business" });
  await business.scrollIntoViewIfNeeded();
  scrolled();

  await expect(personCard(page, "Rivet the beaver")).toContainText("Mascot, since 1998");
  await expect(business).toBeInViewport();
  await shot("saved-while-scrolled");

  // The place they scrolled to is the one kept: going to another page and back finds it, and so
  // does a reload.
  const rivetsEdit = personCard(page, "Rivet the beaver").getByRole("button", { name: "Edit" });
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Settings" })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(section(page, "Voice")).toBeVisible();
  await page.goBack();
  await expect(rivetsEdit).toBeEnabled();
  await expect(business).toBeInViewport();
  await page.reload();
  await expect(rivetsEdit).toBeEnabled();
  await expect(business).toBeInViewport();
  await shot("kept-after-back-and-reload");
});
