import { newClient, ownName } from "../clients";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn, toasted } from "./steps";

test("An owner can finish a rename after changing the voice model", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Riverside Roofing");
  const renamed = `${name} and Gutters`;
  const id = await newClient(owner, name);

  await page.goto(`/clients/${id}/settings`);
  await signIn(page, owner);
  const field = page.getByRole("textbox", { name: "Internal name" });
  await field.fill(renamed);
  await expect(field).toHaveValue(renamed);

  const model = page.getByRole("combobox", { name: "Voice model" });
  await model.click();
  await page.getByRole("option", { name: "Eleven v3", exact: true }).click();
  await toasted(page, "Voice model set to Eleven v3");
  await expect(model).toHaveText("Eleven v3");
  await expect(field).toHaveValue(renamed);
  await page.getByRole("button", { name: "Rename client" }).click();
  await toasted(page, "Client renamed");
  await expect(pageHeading(page)).toContainText(renamed);
  await expect(model).toHaveText("Eleven v3");
  await shot("both-settings-saved");
});
