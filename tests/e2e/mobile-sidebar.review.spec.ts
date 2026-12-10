import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("The mobile sidebar closes when someone picks the page they are already on", async ({
  page,
  shot,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const menu = page.getByRole("dialog", { name: "Menu" });
  await toggle.click();
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(pageHeading(page)).toHaveText("Settings");
  await expect(menu).toBeHidden();
  await shot("mobile-settings");

  await toggle.click();
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: /Priya Nair/ }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(menu).toBeHidden();
  await shot("mobile-current-page");
});
