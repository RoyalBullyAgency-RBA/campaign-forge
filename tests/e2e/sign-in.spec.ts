// Signing in: the only way into the app.
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("A teammate signs in with their email and password, and a wrong one signs nobody in", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(pageHeading(page)).toHaveText("Sign in");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await shot("sign-in");

  await signIn(page, me, "not-the-password");
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue(me.email);
  await shot("wrong-password");

  await signIn(page, me);
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(pageHeading(page)).toHaveText("Settings");
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByRole("link", { name: /Priya Nair.*Admin/ })).toBeVisible();
  await expect(page.getByRole("banner")).toContainText("Agency");
  await shot("signed-in");
});
