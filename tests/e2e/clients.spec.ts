// Clients: adding one, filling in its business facts, and what it still needs to be ready.
import { newClient, ownName } from "../clients";
import { newAccount, newTeammate } from "../team";
import { expect, test } from "./another";
import { pageHeading, section, signIn, toasted } from "./steps";

test("An owner adds a client and the dashboard says what it still needs to be ready", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Harbor Lane Bakery");
  await page.goto("/clients");
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText("Clients");
  await expect(page.getByText(/^\d+ clients?\.$/)).toBeVisible();
  await shot("clients");

  await page.getByRole("button", { name: "New client" }).click();
  const dialog = page.getByRole("dialog", { name: "New client" });
  await dialog.getByLabel("Client name").fill(name);
  await shot("new-client-named");
  await dialog.getByRole("button", { name: "Create client" }).click();

  await expect(page).toHaveURL(/\/clients\/[0-9a-f-]{36}\/profile$/);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Needs name and phone`));
  await expect(section(page, "Business").getByText("Needed. Not added yet.")).toHaveCount(2);
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await shot("new-client-profile");

  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await expect(switcher).toHaveAccessibleName(new RegExp(`^Switch from ${name} Client$`));
  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(page.getByText(/^\d+ of \d+ clients are ready for content\.$/)).toBeVisible();
  const row = section(page, "Not ready yet").getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Needs the name in content and a phone number");
  await expect(row.getByRole("link", { name: "Add details" })).toBeVisible();
  await row.scrollIntoViewIfNeeded();
  await shot("dashboard-not-ready");

  // The Clients list has it too, with what it needs.
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Clients" })
    .click();
  await expect(pageHeading(page)).toHaveText("Clients");
  const listed = page.getByRole("row").filter({ hasText: name });
  await expect(listed).toContainText("Needs the name in content and a phone number");
});

test("A signed-in account outside the team gets the team notice on a Profile link", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, ownName("Harbor Lane Bakery"));
  const account = await newAccount();
  const address = `/clients/${id}/profile`;
  await page.goto(address);
  await signIn(page, account);
  await expect(pageHeading(page)).toHaveText("This account isn't on the team");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await shot("not-on-team-from-profile");
});

test("A teammate can read every missing detail on a phone", async ({ page, shot }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const member = await newTeammate("Taylor", "member");
  const name = ownName("Harbor Lane Bakery");
  await newClient(member, name);
  await page.goto("/dashboard");
  await signIn(page, member);

  const row = section(page, "Not ready yet").getByRole("listitem").filter({ hasText: name });
  const message = row.getByText("Needs the name in content and a phone number");
  await expect(message).toBeVisible();
  await shot("missing-details-on-phone");
  await expect
    .poll(() => message.evaluate((element) => element.scrollWidth <= element.clientWidth))
    .toBe(true);
});

const SAVED_FACTS = [
  "Lakeview Plumbing & Drain",
  "(217) 555-0173",
  "office@lakeviewplumbing.com",
  "lakeviewplumbing.com",
  "310 Lake Shore Dr, Springfield, IL 62712",
];

test("An owner fills in a client's business name and phone and the client becomes ready", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const jordan = await newTeammate("Jordan Reyes", "member");
  const name = ownName("Lakeview Plumbing");
  await newClient(jordan, name);
  await page.goto("/dashboard");
  await signIn(page, owner);
  const notReady = section(page, "Not ready yet");
  const waiting = notReady.getByRole("listitem").filter({ hasText: name });
  await expect(waiting).toContainText("Needs the name in content and a phone number");
  await waiting.scrollIntoViewIfNeeded();
  await shot("dashboard");

  await waiting.getByRole("link", { name: "Add details" }).click();
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Needs name and phone`));
  const business = section(page, "Business");
  await expect(business.getByRole("button", { name: "Save business" })).toBeVisible();
  await shot("business-open");

  await business.getByRole("textbox", { name: "Business name" }).fill("Lakeview Plumbing & Drain");
  await business.getByRole("textbox", { name: "Phone" }).fill("(217) 555-0173");
  await business.getByRole("textbox", { name: /^Email/ }).fill("office@lakeviewplumbing.com");
  await business.getByRole("textbox", { name: /^Website/ }).fill("lakeviewplumbing.com");
  await business
    .getByRole("textbox", { name: /^Address/ })
    .fill("310 Lake Shore Dr, Springfield, IL 62712");
  await shot("business-filled");
  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));
  await expect(business.getByRole("textbox")).toHaveCount(0);
  for (const fact of SAVED_FACTS) {
    await expect(business.getByText(fact, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();
  await shot("client-ready");
  const profile = page.url();

  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(notReady.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
  const edited = section(page, "Recently edited").getByRole("listitem").filter({ hasText: name });
  await expect(edited).toHaveText(new RegExp(`${name}\\s*just now by Stefan`));
  await shot("dashboard-after");

  // What was saved is there when the Profile is loaded again, and for another teammate.
  await page.goto(profile);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));
  for (const fact of SAVED_FACTS) {
    await expect(business.getByText(fact, { exact: true })).toBeVisible();
  }
  const jordansPage = await another();
  await jordansPage.goto(profile);
  await signIn(jordansPage, jordan);
  await expect(pageHeading(jordansPage)).toHaveText(new RegExp(`${name}\\s*Ready`));
  const theirs = section(jordansPage, "Business");
  for (const fact of SAVED_FACTS) {
    await expect(theirs.getByText(fact, { exact: true })).toBeVisible();
  }
});

test("A fact marked not sure with a note and a source shows on the dashboard under Facts to check", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Riverside Roofing");
  await newClient(owner, name, {
    businessName: "Riverside Roofing",
    phone: "(217) 555-0148",
    email: "office@riversideroofingil.com",
    website: "riversideroofingil.com",
    address: "1200 River Rd, Springfield, IL 62701",
  });
  await page.goto("/dashboard");
  await signIn(page, owner);
  const facts = section(page, "Facts to check");
  await expect(facts).toContainText("Entries someone marked not sure.");
  await expect(facts.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
  await shot("dashboard-nothing-to-check");

  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Switch/ })
    .click();
  const switching = page.getByRole("dialog");
  await switching.getByRole("textbox", { name: "Find a client" }).fill(name);
  await switching.getByRole("button", { name: new RegExp(name) }).click();
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready$`));

  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  const phone = business.getByRole("textbox", { name: "Phone", exact: true });
  await phone.locator("xpath=..").getByRole("button", { name: "Mark not sure" }).click();
  await business
    .getByRole("textbox", { name: "Not sure: note" })
    .fill("Might be the old office line");
  await business
    .getByRole("textbox", { name: "Not sure: source" })
    .fill("2019 flyer on the office wall");
  await phone.scrollIntoViewIfNeeded();
  await shot("phone-marked-not-sure");

  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toContainText("1 not sure");
  await expect(
    business.getByLabel(
      "Not sure: Might be the old office line. Source: 2019 flyer on the office wall",
    ),
  ).toBeVisible();
  // Hovering anywhere on the fact's box shows its note, not only on its mark.
  await business.getByText("(217) 555-0148", { exact: true }).hover();
  const note = page.getByRole("tooltip");
  await expect(note).toContainText("Might be the old office line");
  await expect(note).toContainText("Source: 2019 flyer on the office wall");
  await shot("note-on-hover");

  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Switch/ })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  const listed = facts.getByRole("listitem").filter({ hasText: name });
  await expect(listed).toHaveText(
    new RegExp(
      `^${name}\\s*1 to check\\s*Phone\\s*Might be the old office line\\s*Source: 2019 flyer on the office wall$`,
    ),
  );
  await listed.scrollIntoViewIfNeeded();
  await shot("dashboard-facts-to-check");

  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Clients" })
    .click();
  await expect(pageHeading(page)).toHaveText("Clients");
  const row = page.getByRole("row").filter({ hasText: name });
  // An amber mark and the number, as the prototype's To check column shows it.
  await expect(row.getByRole("cell").nth(2)).toHaveText("1");
  await row.scrollIntoViewIfNeeded();
  await shot("clients-to-check");
});

test("An owner takes the not sure mark off a fact and the dashboard no longer lists it", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Summit Pest Control");
  const id = await newClient(owner, name, {
    businessName: "Summit Pest Control",
    phone: "(217) 555-0110",
    email: "hello@summitpest.test",
    doubts: {
      phone: { note: "Two numbers on their site", source: "Their website" },
      email: { note: "", source: "A business card" },
    },
  });
  await page.goto("/dashboard");
  await signIn(page, owner);
  const listed = section(page, "Facts to check").getByRole("listitem").filter({ hasText: name });
  await expect(listed).toHaveText(
    new RegExp(
      `^${name}\\s*2 to check\\s*Phone\\s*Two numbers on their site\\s*Source: Their website\\s*Email\\s*Source: A business card$`,
    ),
  );
  await listed.scrollIntoViewIfNeeded();
  await shot("dashboard-two-to-check");

  await listed.getByRole("link", { name }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${id}/profile$`));
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready\\s*2 not sure$`));
  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  const phone = business.getByRole("textbox", { name: "Phone", exact: true });
  await expect(business.getByRole("textbox", { name: "Not sure: note" }).first()).toHaveValue(
    "Two numbers on their site",
  );
  await phone
    .locator("xpath=..")
    .getByRole("button", { name: /^Not sure/ })
    .click();
  await expect(
    phone.locator("xpath=..").getByRole("button", { name: "Mark not sure" }),
  ).toBeVisible();
  await expect(business.getByRole("textbox", { name: "Not sure: source" })).toHaveCount(1);
  await shot("phone-mark-taken-off");

  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready\\s*1 not sure$`));
  await expect(business.getByLabel("Not sure: Source: A business card")).toBeVisible();
  await expect(business.getByLabel(/Two numbers/)).toHaveCount(0);

  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Switch/ })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await expect(listed).toHaveText(
    new RegExp(`^${name}\\s*1 to check\\s*Email\\s*Source: A business card$`),
  );
  await listed.scrollIntoViewIfNeeded();
  await shot("dashboard-one-to-check");
});

test("An owner edits one card at a time and Cancel leaves it as it was", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  const id = await newClient(owner, ownName("Riverside Roofing"), {
    businessName: "Riverside Roofing",
    phone: "(217) 555-0148",
    email: "office@riversideroofingil.com",
    website: "riversideroofingil.com",
    address: "1200 River Rd, Springfield, IL 62701",
  });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  // While a card is open, no card's Edit is offered, so only one is changed at a time.
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await business.getByRole("textbox", { name: "Phone" }).fill("(217) 555-0199");
  await business
    .getByRole("textbox", { name: /^Address/ })
    .fill("45 Mill St, Springfield, IL 62702");
  await shot("business-changed");

  await business.getByRole("button", { name: "Cancel" }).click();
  await expect(business.getByRole("button", { name: "Edit" })).toBeEnabled();
  await expect(business.getByRole("textbox")).toHaveCount(0);
  for (const fact of [
    "Riverside Roofing",
    "(217) 555-0148",
    "office@riversideroofingil.com",
    "riversideroofingil.com",
    "1200 River Rd, Springfield, IL 62701",
  ]) {
    await expect(business.getByText(fact, { exact: true })).toBeVisible();
  }
  await expect(business.getByText("(217) 555-0199")).toHaveCount(0);
  await shot("business-as-it-was");

  await business.getByRole("button", { name: "Edit" }).click();
  await expect(business.getByRole("textbox", { name: "Phone" })).toHaveValue("(217) 555-0148");
  await expect(business.getByRole("textbox", { name: /^Address/ })).toHaveValue(
    "1200 River Rd, Springfield, IL 62701",
  );
  await shot("opened-again-unchanged");
});

test("An owner takes a client's phone number away and the client is not ready again", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Summit Pest Control");
  const id = await newClient(owner, name, {
    businessName: "Summit Pest Control",
    phone: "(217) 555-0110",
  });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));
  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  await business.getByRole("textbox", { name: "Phone" }).clear();
  await shot("phone-taken-away");

  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Needs phone`));
  await expect(business.getByText("Needed. Not added yet.")).toHaveCount(1);
  await shot("client-needs-phone");

  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  const waiting = section(page, "Not ready yet").getByRole("listitem").filter({ hasText: name });
  await expect(waiting).toContainText("Needs a phone number");
  await waiting.scrollIntoViewIfNeeded();
  await shot("dashboard-not-ready-again");
});

test("An owner renames a client and picks its voice model in the client's settings", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const jordan = await newTeammate("Jordan Reyes", "member");
  const name = ownName("Riverside Roofing");
  const renamed = `${name} and Gutters`;
  const id = await newClient(jordan, name, {
    businessName: "Riverside Roofing",
    phone: "(217) 555-0148",
  });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const sidebar = page.getByRole("navigation", { name: "Main" });
  await sidebar.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${id}/settings$`));
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));
  const internalName = page.getByRole("textbox", { name: "Internal name" });
  await expect(internalName).toHaveValue(name);
  await expect(page.getByRole("button", { name: "Rename client" })).toBeDisabled();
  await shot("client-settings");

  await internalName.fill(renamed);
  await expect(page.getByRole("button", { name: "Rename client" })).toBeEnabled();
  await shot("new-name-typed");
  await page.getByRole("button", { name: "Rename client" }).click();
  await toasted(page, "Client renamed");
  await expect(pageHeading(page)).toHaveText(new RegExp(`${renamed}\\s*Ready`));
  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await expect(switcher).toHaveAccessibleName(`Switch from ${renamed} Client`);
  await expect(page.getByText(/Last edited just now by Stefan/)).toBeVisible();

  const model = page.getByRole("combobox", { name: "Voice model" });
  await expect(model).toHaveText("Eleven v4");
  await model.click();
  await expect(page.getByRole("option")).toHaveText(["Eleven v4", "Eleven v4 Turbo", "Eleven v3"]);
  await shot("voice-models");
  await page.getByRole("option", { name: "Eleven v3", exact: true }).click();
  await toasted(page, "Voice model set to Eleven v3");
  await expect(model).toHaveText("Eleven v3");
  await shot("renamed-and-v3");

  // Both are saved: the page reads them again as they were saved, and so does another teammate.
  await page.reload();
  await expect(internalName).toHaveValue(renamed);
  await expect(model).toHaveText("Eleven v3");
  const jordansPage = await another();
  await jordansPage.goto(`/clients/${id}/settings`);
  await signIn(jordansPage, jordan);
  await expect(jordansPage.getByRole("textbox", { name: "Internal name" })).toHaveValue(renamed);
  await expect(jordansPage.getByRole("combobox", { name: "Voice model" })).toHaveText("Eleven v3");

  // The new name is what the agency's pages list.
  await switcher.click();
  await page.getByRole("dialog").getByRole("button", { name: "Agency", exact: true }).click();
  await expect(pageHeading(page)).toHaveText("Dashboard");
  const edited = section(page, "Recently edited").getByRole("listitem").filter({ hasText: name });
  await expect(edited).toHaveText(new RegExp(`${renamed}\\s*just now by Stefan`));
  await shot("renamed-on-dashboard");
  await sidebar.getByRole("link", { name: "Clients" }).click();
  await expect(pageHeading(page)).toHaveText("Clients");
  const listed = page.getByRole("row").filter({ hasText: name });
  await expect(listed.getByRole("link")).toHaveText(new RegExp(`${renamed}$`));
  await listed.scrollIntoViewIfNeeded();
  await shot("renamed-in-clients");
});

test("An owner deletes a client after being asked first", async ({ page, shot, another }) => {
  const owner = await newTeammate("Stefan", "owner");
  const priya = await newTeammate("Priya Nair", "admin");
  const name = ownName("Riverside Roofing");
  const id = await newClient(owner, name, {
    businessName: "Riverside Roofing",
    phone: "(217) 555-0148",
  });
  await page.goto(`/clients/${id}/settings`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));
  const remove = page.getByRole("button", { name: "Delete client" });
  await expect(remove).toBeEnabled();
  await remove.scrollIntoViewIfNeeded();
  await shot("danger-zone");

  await remove.click();
  const ask = page.getByRole("alertdialog", { name: `Delete ${name}?` });
  await expect(ask).toContainText("business details");
  await expect(ask).toContainText("You can't undo this.");
  await shot("asked-first");

  await ask.getByRole("button", { name: "Keep client" }).click();
  await expect(ask).toBeHidden();
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready`));

  await remove.click();
  await ask.getByRole("button", { name: `Delete ${name}` }).click();
  await toasted(page, `${name} deleted`);
  await expect(page).toHaveURL(/\/clients$/);
  await expect(pageHeading(page)).toHaveText("Clients");
  await expect(page.getByRole("row").filter({ hasText: name })).toHaveCount(0);
  await shot("client-gone");

  // It's gone for the whole team: nobody finds it in the switcher, and its pages are gone.
  const switcher = page.getByRole("banner").getByRole("button", { name: /^Switch/ });
  await switcher.click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Find a client" }).fill(name);
  await expect(page.getByRole("dialog")).toContainText(`No client called “${name}”.`);
  const priyasPage = await another();
  await priyasPage.goto(`/clients/${id}/profile`);
  await signIn(priyasPage, priya);
  await expect(priyasPage.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test("An owner can add a phone without changing a valid saved business email", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const email = "dispatch=roof@example.com";
  const id = await newClient(owner, ownName("Riverside Roofing"), {
    businessName: "Riverside Roofing",
    email,
  });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  const business = section(page, "Business");
  await business.getByRole("button", { name: "Edit" }).click();
  await expect(business.getByRole("textbox", { name: /^Email/ })).toHaveValue(email);
  await business.getByRole("textbox", { name: "Phone" }).fill("(217) 555-0148");
  await shot("phone-filled");
  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(business.getByText(email, { exact: true })).toBeVisible();
  await expect(business.getByText("(217) 555-0148", { exact: true })).toBeVisible();
  await shot("business-saved");
});

test("A mark with no note or no source says so, and a blank fact can't be marked not sure", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const name = ownName("Summit Pest Control");
  const id = await newClient(owner, name, {
    businessName: "Summit Pest Control",
    phone: "(217) 555-0110",
    email: "hello@summitpest.test",
    doubts: {
      phone: { note: "Two numbers on their site", source: "" },
      email: { note: "", source: "A business card" },
    },
  });
  await page.goto(`/clients/${id}/profile`);
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText(new RegExp(`${name}\\s*Ready\\s*2 not sure$`));
  const business = section(page, "Business");

  // Hovering anywhere on a marked fact's box shows its note, and says when no source was given.
  await business.getByText("(217) 555-0110", { exact: true }).hover();
  const phoneNote = page.getByRole("tooltip").filter({ hasText: "Two numbers on their site" });
  await expect(phoneNote).toContainText("Source: not given");
  await shot("note-without-source");

  // Focusing one from the keyboard shows it too, and says when no note was added.
  await page.keyboard.press("Escape");
  await expect(phoneNote).toHaveCount(0);
  await business.getByRole("button", { name: /^hello@summitpest\.test\. Not sure/ }).focus();
  const emailNote = page.getByRole("tooltip").filter({ hasText: "A business card" });
  await expect(emailNote).toContainText("No note added.");
  await expect(emailNote).toContainText("Source: A business card");
  await shot("source-without-note");

  await business.getByRole("button", { name: "Edit" }).click();
  // An optional fact's field is named with it: "Website optional".
  const field = (fact: string) => business.getByRole("textbox", { name: new RegExp(`^${fact}`) });
  const row = (fact: string) => field(fact).locator("xpath=..");
  // A fact with no value can't be marked not sure: there's nothing to be unsure of.
  await expect(row("Website").getByRole("button", { name: "Mark not sure" })).toBeDisabled();
  await expect(row("Address").getByRole("button", { name: "Mark not sure" })).toBeDisabled();
  await expect(row("Email").getByRole("button", { name: /^Not sure/ })).toBeVisible();
  await field("Website").scrollIntoViewIfNeeded();
  await shot("blank-fact-not-markable");

  // Clearing a marked fact says its mark goes with it on save, rather than dropping it unsaid.
  await business.getByRole("textbox", { name: "Phone", exact: true }).fill("");
  const phoneMark = business.getByRole("group", { name: "Phone: not sure" });
  await expect(phoneMark).toContainText(
    "A fact needs a value to be marked not sure. Without one, this mark goes when you save.",
  );
  await expect(business.getByRole("group", { name: "Email: not sure" })).not.toContainText(
    "A fact needs a value",
  );
  await phoneMark.scrollIntoViewIfNeeded();
  await shot("mark-on-blank-fact");

  await business.getByRole("button", { name: "Save business" }).click();
  await toasted(page, "Business saved");
  await expect(pageHeading(page)).toContainText("1 not sure");
  await expect(business.getByLabel(/Two numbers/)).toHaveCount(0);
});
