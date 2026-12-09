// The starter's home page, the one screen the app has before its first feature.
import { expect, test } from "./fixtures";

test("A visitor opens Campaign Companion and sees its home page", async ({ page, shot }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Campaign Companion");
  await expect(page.getByRole("img", { name: "Your app will live here!" })).toBeVisible();
  await shot("home");
});
