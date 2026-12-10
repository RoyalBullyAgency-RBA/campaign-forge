import { newClient, ownName } from "../clients";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("Keeping a client returns focus to the button that opened the confirmation", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Riverside Roofing");
  const id = await newClient(owner, name);

  await page.goto(`/clients/${id}/settings`);
  await signIn(page, owner);
  const remove = page.getByRole("button", { name: "Delete client", exact: true });
  await expect(remove).toBeEnabled();
  await remove.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("alertdialog", { name: `Delete ${name}?` });
  const keep = dialog.getByRole("button", { name: "Keep client" });
  await expect(keep).toBeFocused();
  await shot("confirming-delete");
  await page.keyboard.press("Enter");

  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  await shot("back-at-delete-button");
});
