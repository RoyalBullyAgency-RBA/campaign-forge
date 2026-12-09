// Who gets in, and what each role can do.
import { expect, signIn, test, toasted, unique } from "./helpers";

test("an invite link brings a new teammate in as a member, who can't manage the team or delete clients", async ({
  page,
  browser,
  shot,
}) => {
  await signIn(page, "owner");
  await page.goto("/settings/team");
  const links = page.locator("code");
  await expect(page.getByRole("heading", { name: "Teammates" })).toBeVisible();
  const before = await links.allTextContents();
  await page.getByRole("button", { name: "Create and copy link" }).click();
  await expect(links).toHaveCount(before.length + 1);
  const link = (await links.allTextContents()).find((l) => !before.includes(l)) ?? "";
  expect(link).toMatch(/\/join\/[0-9a-f]+$/);
  await shot("invite");

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(new URL(link).pathname);
  await expect(guest.getByRole("heading", { name: "Join as Member" })).toBeVisible();
  await shot("join", guest);
  const email = `${unique("new").replace(" ", "-").toLowerCase()}@campaign-forge.test`;
  await guest.getByLabel("Your name").fill("Nia New");
  await guest.getByLabel("Email").fill(email);
  await guest.getByLabel("Password").fill("password123");
  await guest.getByRole("button", { name: "Create account and join" }).click();
  await expect(guest.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(guest.getByText("Nia New")).toBeVisible();

  await guest.goto("/settings/team");
  await expect(guest).toHaveURL(/\/settings\/account$/);
  await expect(guest.getByText("How you appear to the team")).toBeVisible();
  await expect(guest.getByRole("link", { name: "Team" })).toHaveCount(0);
  await shot("member-account", guest);

  await page.reload();
  await expect(page.getByRole("cell", { name: "Nia New" }).first()).toBeVisible();
  await shot("joined");
  await guest.close();
});

test("a member sees why they can't delete a client", async ({ page, shot }) => {
  await signIn(page, "owner");
  await page.getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("button", { name: "New client" }).click();
  const name = unique("Member Test");
  await page.getByLabel("Client name").fill(name);
  await page.getByRole("button", { name: "Create client" }).click();
  await expect(page).toHaveURL(/\/profile/);
  const settings = page.url().replace(/\/profile.*$/, "/settings");

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await signIn(page, "member");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.goto(settings);
  await expect(page.getByRole("button", { name: "Delete client" })).toBeDisabled();
  await expect(page.getByText("Only an owner or admin can delete a client.")).toBeVisible();
  await shot("delete-refused");
});

test("a signed-in account that isn't on the team is turned away", async ({ page, shot }) => {
  await signIn(page, "outsider");
  await expect(page.getByRole("heading", { name: "This account isn't on the team" })).toBeVisible();
  await shot("not-staff");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await shot("sign-in");
});

test("a revoked or mistyped invite link says so", async ({ page, shot }) => {
  await page.goto("/join/0000deadbeef");
  await expect(page.getByRole("heading", { name: "This invite link doesn't work" })).toBeVisible();
  await shot("invite-refused");
  void toasted;
});
