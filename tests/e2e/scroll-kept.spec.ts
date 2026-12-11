// A Profile reloaded is where it was left: the address keeps the card that's open, and the page
// keeps how far down it was. The router keeps a page's place only once it has seen the page scroll,
// which for a person is always before their next click.
import { newClient } from "../clients";
import { newPerson } from "../people";
import { newTeammate } from "../team";
import { CALLUM, ERIC } from "../voices";
import { expect, test } from "./fixtures";
import { pageHeading, personCard, signIn } from "./steps";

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
