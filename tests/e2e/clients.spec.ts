// Clients: adding one, and what it still needs to be ready.
import { ownName } from "../clients";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, section, signIn } from "./steps";

test("An owner adds a client and the dashboard says what it still needs to be ready", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Harbor Lane Bakery");
  await page.goto("/clients");
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText("Clients");
  await expect(page.getByText(/^\d+ clients?\.$/)).toBeVisible();
  await shot("clients");

  await page.getByRole("button", { name: "New client" }).click();
  const dialog = page.getByRole("dialog", { name: "New client" });
  await dialog.getByLabel("Client name").fill(name);
  await shot("new-client-named");
  await dialog.getByRole("button", { name: "Create client" }).click();

  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\/profile$/);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Needs name and phone`));
  await expect(section(page, "Business").getByText("Needed. Not added yet.")).toHaveCount(2);
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await shot("new-client-profile");

  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await expect(switcher).toHaveAccessibleName(new RegExp(`^Switch from ${name} Client$`));
  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(page.getByText(/^\d+ of \d+ clients are ready for content\.$/)).toBeVisible();
  const row = section(page, "Not ready yet").getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Needs the name in content and a phone number");
  await expect(row.getByRole("link", { name: "Add details" })).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  await shot("dashboard-not-ready");

  // The Clients list has it too, with what it needs.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Clients" })
    .click();
  await expect(pageHeading(page)).toHaveText("Clients");
  const listed = page.getByRole("row").filter({ hasText: name });
  await expect(listed).toContainText("Needs the name in content and a phone number");
});
