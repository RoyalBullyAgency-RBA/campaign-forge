import { changedRole, newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { choices, section, signIn, toasted } from "./steps";

test("An admin sees the saved role when a role change is refused", async ({
  browser,
  page,
  shot,
}) => {
  const admin = await newTeammate("Alex", "admin");
  const owner = await newTeammate("Priya", "owner");
  const jordan = await newTeammate("Jordan", "member");

  await page.goto("/settings/team");
  await signIn(page, admin);
  const adminRow = section(page, "Teammates").getByRole("row").filter({ hasText: jordan.email });
  const adminPicker = adminRow.getByRole("combobox", { name: "Role for Jordan" });
  await expect(adminPicker).toHaveText("Member");
  await shot("admin-reads-member-role");

  const ownerContext = await browser.newContext();
  try {
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto(new URL("/settings/team", page.url()).href);
    await signIn(ownerPage, owner);
    const ownerRow = section(ownerPage, "Teammates")
      .getByRole("row")
      .filter({ hasText: jordan.email });
    await ownerRow.getByRole("combobox", { name: "Role for Jordan" }).click();
    await choices(ownerPage)
      .filter({ hasText: /^Owner$/ })
      .click();
    await toasted(ownerPage, "Jordan is now an Owner");
    await shot("owner-saves-owner-role", ownerPage);
  } finally {
    await ownerContext.close();
  }

  await adminPicker.click();
  await choices(page)
    .filter({ hasText: /^Admin$/ })
    .click();
  await expect(adminRow.getByRole("cell").nth(1)).toHaveText("Owner");
  await shot("admin-sees-saved-role");
});

test("An owner whose role change comes after someone else's is told the role as saved is shown", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Priya", "owner");
  const jordan = await newTeammate("Jordan", "member");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const row = section(page, "Teammates").getByRole("row").filter({ hasText: jordan.email });
  const picker = row.getByRole("combobox", { name: "Role for Jordan" });
  await expect(picker).toHaveText("Member");

  // Someone else makes Jordan an Admin while this page still shows Member.
  await changedRole(jordan, "admin");
  await picker.click();
  await choices(page)
    .filter({ hasText: /^Owner$/ })
    .click();
  // The page has read the team again and shows the role as saved, so the toast says so rather
  // than asking for a reload.
  await toasted(page, "Someone else changed this teammate first. Their role as saved is shown.");
  await expect(picker).toHaveText("Admin");
  await shot("teammate-changed-first");
});
