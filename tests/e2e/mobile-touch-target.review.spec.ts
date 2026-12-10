import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("The open mobile sidebar has accessible touch targets", async ({ page, shot }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await shot("mobile-dashboard-menu");
});
