// The app frame: the sidebar and the switcher between the agency and each client.
import { expect, pageHeading, test } from "./helpers";

test("A teammate hides the sidebar and switches between the agency and a client", async ({ page, shot }) => {
  await page.goto("/v2/dashboard");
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
  await expect(switcher).toHaveAccessibleName("Switch (now Agency)");
  await switcher.click();
  const list = page.getByRole("dialog");
  await list.getByPlaceholder("Find a client").fill("river");
  await expect(list.getByRole("button")).toHaveText([/Riverside Roofing\s*Ready/, "New client"]);
  await shot("switcher-search");

  await list.getByRole("button", { name: /Riverside Roofing/ }).click();
  await expect(page).toHaveURL(/\/v2\/clients\/riverside-roofing\/profile/);
  await expect(switcher).toHaveAccessibleName("Switch (now Riverside Roofing)");
  await expect(pageHeading(page)).toContainText("Riverside Roofing");
  // The sidebar stays as it was left.
  await expect(nav).toBeHidden();
  await shot("client-sidebar-still-hidden");

  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(page).toHaveURL(/\/v2\/dashboard$/);
  await expect(switcher).toHaveAccessibleName("Switch (now Agency)");
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(nav).toBeHidden();
  await shot("agency-sidebar-still-hidden");

  // Ctrl+B brings it back.
  await page.keyboard.press("Control+b");
  await expect(nav).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await shot("sidebar-back");
});
