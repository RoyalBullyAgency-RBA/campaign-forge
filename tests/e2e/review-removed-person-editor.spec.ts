// A person's editor stays open across a reload (the address holds it). When a teammate removes
// that person meanwhile, the save says to reload, and the Profile after the reload has to still be
// one a person can change: nothing stays open, and Add person, Brand's Edit and each person's Edit
// are there to use.
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/database.types";

import { newClient, ownName } from "../clients";
import { elevenLabs } from "../fakes/elevenlabs.ts";
import { newPerson } from "../people";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { ACCOUNT, CALLUM, ERIC } from "../voices";
import { expect, test } from "./fixtures";
import { personCard, section, signIn, toasted } from "./steps";

/** A teammate elsewhere removes this person, as Remove person does. */
async function removedElsewhere(id: string): Promise<void> {
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey, { auth: { persistSession: false } });
  const { error } = await db.from("people").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

test("An owner whose person was removed by a teammate while editing them can still change the Profile after reloading", async ({
  page,
  shot,
}) => {
  elevenLabs.holds(ACCOUNT);
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, ownName("Riverside Roofing"));
  await newPerson(id, { name: "Dale Whitaker", title: "Owner", voice: ERIC });
  const rivet = await newPerson(id, { name: "Rivet the beaver", title: "Mascot", voice: CALLUM });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);

  await personCard(page, "Rivet the beaver").getByRole("button", { name: "Edit" }).click();
  const card = personCard(page, "Editing Rivet the beaver");
  await card.getByRole("textbox", { name: "Title" }).fill("Mascot, since 1998");
  await removedElsewhere(rivet);
  await card.getByRole("button", { name: "Save person" }).click();
  await toasted(page, /Reload the page/);
  await shot("saved-after-removal");

  await page.reload();
  const people = section(page, "People");
  await expect(personCard(page, "Rivet the beaver")).toHaveCount(0);
  await expect(personCard(page, "Dale Whitaker")).toBeVisible();
  await shot("after-reload");
  await expect(people.getByRole("button", { name: "Add person" })).toBeEnabled();
  await expect(
    personCard(page, "Dale Whitaker").getByRole("button", { name: "Edit" }),
  ).toBeVisible();
  await expect(section(page, "Brand").getByRole("button", { name: "Edit" })).toBeVisible();
});
