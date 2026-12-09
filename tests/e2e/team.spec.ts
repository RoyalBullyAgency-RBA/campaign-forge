// Who's on the team, and what an account that isn't sees.
import { newAccount, newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("An account that is not on the team sees only that it is not on the team and Sign out", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const stranger = await newAccount();
  await page.goto("/dashboard");
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("dashboard-as-owner");

  await page
    .getByRole("complementary")
    .getByRole("link", { name: /Stefan/ })
    .click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, stranger);
  const notice = page.getByRole("heading", { level: 1 });
  await expect(notice).toHaveText("This account isn't on the team");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  // Nothing else of the app: no sidebar, no top bar, no links.
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("main")).toHaveCount(0);
  await expect(page.getByRole("link")).toHaveCount(0);
  await shot("not-on-the-team");

  // The same from any other page of the app.
  await page.goto("/settings/account");
  await expect(notice).toHaveText("This account isn't on the team");
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await shot("not-on-the-team-from-settings");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/sign-in/);
  await shot("signed-out");
});
