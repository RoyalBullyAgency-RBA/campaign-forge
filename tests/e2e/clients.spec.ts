// Clients: adding one, what it needs to be ready, facts to check, and a client's Settings.
import { expect, pageHeading, profileSection, section, test, toasted } from "./helpers";

test("An owner adds a client and the dashboard says what it still needs to be ready", async ({ page, shot }) => {
  await page.goto("/v2/clients");
  await expect(page.getByText("3 clients.")).toBeVisible();
  await shot("clients");

  await page.getByRole("button", { name: "New client" }).click();
  const dialog = page.getByRole("dialog", { name: "New client" });
  await dialog.getByLabel("Client name").fill("Harbor Lane Bakery");
  await shot("new-client-named");
  await dialog.getByRole("button", { name: "Create client" }).click();

  await expect(page).toHaveURL(/\/v2\/clients\/harbor-lane-bakery\/profile/);
  await expect(pageHeading(page)).toHaveText(/Harbor Lane Bakery\s*Needs name and phone/);
  await expect(section(page, "Business").getByText("Needed. Not added yet.")).toHaveCount(2);
  await shot("new-client-profile");

  await page.getByRole("banner").getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(page.getByText("1 of 4 clients are ready for content.")).toBeVisible();
  const row = section(page, "Not ready yet").getByRole("listitem").filter({ hasText: "Harbor Lane Bakery" });
  await expect(row).toContainText("Needs the name in content and a phone number");
  await row.scrollIntoViewIfNeeded();
  await shot("dashboard-not-ready");
});

test("An owner fills in a client's business name and phone and the client becomes ready", async ({ page, shot }) => {
  await page.goto("/v2/dashboard");
  const notReady = section(page, "Not ready yet");
  const lakeview = notReady.getByRole("listitem").filter({ hasText: "Lakeview Plumbing" });
  await expect(lakeview).toContainText("Needs the name in content and a phone number");
  await shot("dashboard");

  await lakeview.getByRole("link", { name: "Add details" }).click();
  await expect(pageHeading(page)).toHaveText(/Lakeview Plumbing\s*Needs name and phone/);
  const business = section(page, "Business");
  await expect(business.getByRole("button", { name: "Save business" })).toBeVisible();
  await shot("business-open");

  await business.getByRole("textbox", { name: "Business name", exact: true }).fill("Lakeview Plumbing & Drain");
  await business.getByRole("textbox", { name: "Phone", exact: true }).fill("(217) 555-0173");
  await shot("business-filled");
  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toHaveText(/Lakeview Plumbing\s*Ready/);
  await expect(business.getByRole("listitem")).toHaveText(["Lakeview Plumbing & Drain", "(217) 555-0173"]);
  await shot("client-ready");

  await page.getByRole("banner").getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(page.getByText("2 of 3 clients are ready for content.")).toBeVisible();
  await expect(notReady.getByRole("listitem").filter({ hasText: "Lakeview Plumbing" })).toHaveCount(0);
  await expect(section(page, "Recently edited").getByRole("listitem").first()).toHaveText(/Lakeview Plumbing\s*just now by Stefan/);
  await shot("dashboard-after");
});

test("A fact marked not sure with a note and a source shows on the dashboard under Facts to check", async ({ page, shot }) => {
  await page.goto("/v2/dashboard");
  await expect(section(page, "Facts to check").getByText("Nothing is marked not sure.")).toBeVisible();
  await shot("dashboard-nothing-to-check");
  await page.getByRole("banner").getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Riverside Roofing/ }).click();
  await expect(pageHeading(page)).toHaveText(/Riverside Roofing\s*Ready/);

  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  const phone = business.getByRole("textbox", { name: "Phone", exact: true });
  await phone.locator("xpath=..").getByRole("button", { name: "Mark not sure" }).click();
  await business.getByRole("textbox", { name: "Not sure: note" }).fill("Might be the old office line");
  await business.getByRole("textbox", { name: "Not sure: source" }).fill("2019 flyer on the office wall");
  await phone.scrollIntoViewIfNeeded();
  await shot("phone-marked-not-sure");

  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toContainText("1 not sure");
  const marked = business.getByLabel("Not sure: Might be the old office line. Source: 2019 flyer on the office wall");
  await marked.hover();
  const note = page.getByRole("tooltip");
  await expect(note).toContainText("Might be the old office line");
  await expect(note).toContainText("Source: 2019 flyer on the office wall");
  await shot("note-on-hover");

  await page.getByRole("banner").getByRole("button", { name: /^Switch/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  const facts = section(page, "Facts to check");
  await expect(facts.getByRole("listitem")).toHaveText([/Riverside Roofing\s*1 to check/]);
  await shot("dashboard-facts-to-check");
});

test("An owner edits one card at a time and Cancel leaves it as it was", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  // While Business is open, every other card's Edit waits.
  await expect(section(page, "Brand").getByRole("button", { name: "Edit" })).toBeDisabled();
  await expect(section(page, "People").getByRole("button", { name: "Add person" })).toBeDisabled();
  await business.getByRole("textbox", { name: "Phone", exact: true }).fill("(217) 555-0199");
  await business.getByRole("textbox", { name: "Address", exact: true }).fill("45 Mill St, Springfield, IL 62702");
  await shot("business-changed");

  await business.getByRole("button", { name: "Cancel" }).click();
  await expect(business.getByRole("button", { name: "Edit" })).toBeEnabled();
  await expect(business.getByRole("listitem")).toHaveText([
    "Riverside Roofing",
    "(217) 555-0148",
    "office@riversideroofingil.com",
    "riversideroofingil.com",
    "1200 River Rd, Springfield, IL 62701",
  ]);
  await expect(section(page, "Brand").getByRole("button", { name: "Edit" })).toBeEnabled();
  await shot("business-as-it-was");

  await business.getByRole("button", { name: "Edit" }).click();
  await expect(business.getByRole("textbox", { name: "Phone", exact: true })).toHaveValue("(217) 555-0148");
  await shot("opened-again-unchanged");
});

test("An owner renames a client and picks its voice model in the client's settings", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/profile");
  const sidebar = page.getByRole("complementary");
  await sidebar.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/v2\/clients\/riverside-roofing\/settings$/);
  const name = page.getByRole("textbox", { name: "Internal name" });
  await expect(name).toHaveValue("Riverside Roofing");
  await shot("client-settings");

  await name.fill("Riverside Roofing and Gutters");
  await shot("new-name-typed");
  await page.getByRole("button", { name: "Rename client" }).click();
  await toasted(page, "Client renamed");
  await expect(pageHeading(page)).toContainText("Riverside Roofing and Gutters");
  await expect(page.getByRole("banner").getByRole("button", { name: /^Switch/ })).toHaveAccessibleName("Switch (now Riverside Roofing and Gutters)");

  const model = page.getByRole("combobox", { name: "Voice model" });
  await expect(model).toHaveText("Eleven v4");
  await model.click();
  await expect(page.getByRole("option", { name: "Eleven v3", exact: true })).toBeVisible();
  await shot("voice-models");
  await page.getByRole("option", { name: "Eleven v3", exact: true }).click();
  await toasted(page, "Voice model set to Eleven v3");
  await expect(model).toHaveText("Eleven v3");
  await shot("renamed-and-v3");

  // Hear it on the Profile now uses the model picked here.
  await sidebar.getByRole("link", { name: "Profile" }).click();
  await profileSection(page, "People");
  const hint = section(page, "People").getByText("Eleven v3.");
  await expect(hint).toHaveCount(3);
  await hint.first().scrollIntoViewIfNeeded();
  await shot("profile-uses-v3");
});

test("An owner deletes a client after being asked first", async ({ page, shot }) => {
  await page.goto("/v2/clients/riverside-roofing/settings");
  const remove = page.getByRole("button", { name: "Delete client" });
  await remove.scrollIntoViewIfNeeded();
  await shot("danger-zone");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: "Delete Riverside Roofing?" });
  await expect(ask).toContainText("3 people and 2 reference objects");
  await expect(ask).toContainText("You can't undo this.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep client" }).click();
  await expect(ask).toBeHidden();
  await expect(pageHeading(page)).toContainText("Riverside Roofing");

  await remove.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete Riverside Roofing" }).click();
  await toasted(page, "Riverside Roofing deleted");
  await expect(page).toHaveURL(/\/v2\/clients$/);
  await expect(page.getByText("2 clients.")).toBeVisible();
  await expect(page.getByRole("table").getByRole("link")).toHaveText([/Lakeview Plumbing$/, /Summit Pest Control$/]);
  await shot("client-gone");
});
