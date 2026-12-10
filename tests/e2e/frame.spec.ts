// The app frame: the sidebar, and the switcher between the agency and each client.
import { newClient, ownName } from "../clients";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("A teammate hides the sidebar and switches between the agency and a client", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "member");
  // Another teammate added the client: everyone on the team sees it.
  const jordan = await newTeammate("Jordan Reyes", "admin");
  const name = ownName("Riverside Roofing");
  await newClient(jordan, name, { businessName: "Riverside Roofing", phone: "(217) 555-0148" });
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await shot("sidebar-shown");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(nav).toBeHidden();
  await shot("sidebar-hidden");

  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await expect(switcher).toHaveAccessibleName("Switch from Agency All clients and settings");
  await switcher.click();
  const list = page.getByRole("dialog");
  await list.getByPlaceholder("Find a client").fill("river");
  const riverside = list.getByRole("button", { name: new RegExp(name) });
  await expect(riverside).toHaveText(new RegExp(`${name}\\s*Ready`));
  await expect(list.getByRole("button", { name: "Agency", exact: true })).toHaveCount(0);
  await expect(list.getByRole("button", { name: "New client" })).toBeVisible();
  await shot("switcher-search");

  await riverside.click();
  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\/profile$/);
  await expect(switcher).toHaveAccessibleName(new RegExp(`^Switch from ${name} Client$`));
  await expect(pageHeading(page)).toContainText(name);
  // The sidebar stays as it was left.
  await expect(nav).toBeHidden();
  await shot("client-sidebar-still-hidden");

  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(switcher).toHaveAccessibleName("Switch from Agency All clients and settings");
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(nav).toBeHidden();
  // And after a reload.
  await page.reload();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(nav).toBeHidden();
  await shot("agency-sidebar-still-hidden");

  // Ctrl+B brings it back, and it stays.
  await expect(toggle).toBeEnabled();
  await page.keyboard.press("Control+b");
  await expect(nav).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(nav).toBeVisible();
  await shot("sidebar-back");
});

test("A teammate adds a client from the switcher", async ({ page, shot }) => {
  const me = await newTeammate("Stefan", "member");
  const name = ownName("Harbor Lane Bakery");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "New client" }).click();
  const dialog = page.getByRole("dialog", { name: "New client" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Client name").fill(name);
  await shot("switcher-new-client-named");
  await dialog.getByRole("button", { name: "Create client" }).click();

  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\/profile$/);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Needs name and phone`));
  await expect(switcher).toHaveAccessibleName(new RegExp(`^Switch from ${name} Client$`));
  await shot("switcher-new-client-profile");
});
