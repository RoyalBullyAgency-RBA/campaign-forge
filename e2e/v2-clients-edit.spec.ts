import type { Page } from "@playwright/test";
import { expect, test } from "./fake-backend";
import { ACORN, allowStorage, BIRCH, failStorage, leaveDialog, seedClients, sidebar } from "./helpers";

test.use({ signedIn: true });

const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Details" }).getByRole("link", { name, exact: true });
const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const box = (page: Page, label: string) => page.getByRole("textbox", { name: label, exact: true });
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const save = (page: Page) => press(page, "Save client");

async function edit(page: Page, id: string, tabKey = "facts") {
  await page.goto(`/v2/clients/${id}/details/edit?tab=${tabKey}`);
  await expect(page.getByRole("heading", { level: 1, name: "Edit details" })).toBeVisible();
}

async function fillFacts(page: Page) {
  await box(page, "Legal company name").fill("Birch Sample LLC");
  await box(page, "Stage company name").fill("Birch Plumbing Co");
  for (const [row, platform, phone] of [[1, "Facebook", "555-0111"], [2, "Google", "555-0112"]]) {
    await press(page, "Add Facade phone");
    await group(page, `Facade phone ${row}`).getByLabel("Platform").fill(String(platform));
    await group(page, `Facade phone ${row}`).getByLabel("Phone", { exact: true }).fill(String(phone));
  }
  await box(page, "Facade email").fill("birch-ads@example.com");
  await box(page, "Website").fill("birch.example.com");
  await box(page, "Own phone").fill("555-0113");
  await box(page, "Own email").fill("owner@example.com");
  await press(page, "Add service");
  await box(page, "Service 1").fill("Drains");
  await press(page, "Add service");
  await box(page, "Service 2").fill("Water heaters");
  await press(page, "Add city");
  await box(page, "City 1").fill("Sampleville");
  await press(page, "Add offer");
  await box(page, "Offer 1").fill("Free quote");
}

async function fillOwner(page: Page) {
  await tab(page, "Owner").click();
  await box(page, "Name").fill("Bo Birch");
  await box(page, "How to say it").fill("BOH burch");
  await box(page, "Voice").fill("Calm Bo");
}

async function fillBrand(page: Page) {
  await tab(page, "Brand").click();
  await box(page, "Tagline").fill("Clear drains, clear days");
  await press(page, "Add color");
  await box(page, "Color 1").fill("1a2b3c");
  await press(page, "Add color");
  await box(page, "Color 2").fill("#F2C94C");
}

async function fillStyle(page: Page) {
  await tab(page, "Style").click();
  await box(page, "Reel instructions").fill("Start with the leak.\nEnd on the van.");
}

test.describe("editing", () => {
  test("every written field, on any tab, saves once and survives a reload", async ({ page }) => {
    await seedClients(page, [BIRCH]);
    await edit(page, "birch");
    await fillFacts(page);
    await fillOwner(page);
    await fillBrand(page);
    await fillStyle(page);
    await save(page);
    await expect(page).toHaveURL(/\/v2\/clients\/birch\/details\?tab=style$/);
    await page.reload();
    await expect(group(page, "Reel instructions")).toContainText("Start with the leak.\nEnd on the van.", { useInnerText: true });

    await tab(page, "Facts").click();
    await expect(group(page, "Legal company name")).toContainText("Birch Sample LLC");
    await expect(group(page, "Stage company name")).toContainText("Birch Plumbing Co");
    await expect(group(page, "Facade phones").getByRole("listitem")).toHaveText(["Facebook555-0111", "Google555-0112"]);
    await expect(group(page, "Facade email")).toContainText("birch-ads@example.com");
    await expect(group(page, "Website").getByRole("link")).toHaveText("https://birch.example.com");
    await expect(group(page, "Own phone")).toContainText("555-0113");
    await expect(group(page, "Own email")).toContainText("owner@example.com");
    await expect(group(page, "Services").getByRole("listitem")).toHaveText(["Drains", "Water heaters"]);
    await expect(group(page, "Cities served").getByRole("listitem")).toHaveText(["Sampleville"]);
    await expect(group(page, "Offers").getByRole("listitem")).toHaveText(["Free quote"]);
    await tab(page, "Owner").click();
    await expect(group(page, "Name")).toContainText("Bo Birch");
    await expect(group(page, "How to say it")).toContainText("BOH burch");
    await expect(group(page, "Voice")).toContainText("Calm Bo");
    await tab(page, "Brand").click();
    await expect(group(page, "Tagline")).toContainText("Clear drains, clear days");
    await expect(group(page, "Colors").getByRole("listitem")).toHaveText(["#1A2B3C", "#F2C94C"]);
  });

  test("a Facade phone can be changed and removed", async ({ page }) => {
    const facadePhones = [
      { id: "a", platform: "Facebook", phone: "555-0101" },
      { id: "b", platform: "Google", phone: "555-0102" },
    ];
    await seedClients(page, [{ ...ACORN, facadePhones }]);
    await edit(page, "acorn");
    await press(page, "Remove Facade phone 1");
    await expect(group(page, "Facade phone 1").getByLabel("Platform")).toHaveValue("Google");
    await group(page, "Facade phone 1").getByLabel("Phone", { exact: true }).fill("555-0103");
    await save(page);
    await expect(page).toHaveURL(/\/details\?tab=facts$/);
    await page.reload();
    await expect(group(page, "Facade phones").getByRole("listitem")).toHaveText(["Google555-0103"]);
  });

  test("list rows can be added with Enter, removed, and left blank", async ({ page }) => {
    await seedClients(page, [{ ...ACORN, services: ["Roofs", "Gutters", "Siding"], colors: ["#111111", "#222222"] }]);
    await edit(page, "acorn");
    await press(page, "Remove service 2");
    await expect(box(page, "Service 2")).toHaveValue("Siding");
    await box(page, "Service 1").press("Enter");
    await expect(box(page, "Service 2")).toBeFocused();
    await page.keyboard.type("Skylights");
    await page.keyboard.press("Enter");
    await expect(box(page, "Service 3")).toHaveValue("");
    await expect(box(page, "Service 4")).toHaveValue("Siding");
    await tab(page, "Brand").click();
    await press(page, "Remove color 1");
    await save(page);
    await expect(page).toHaveURL(/\/details\?tab=brand$/);
    await page.reload();
    await expect(group(page, "Colors").getByRole("listitem")).toHaveText(["#222222"]);
    await tab(page, "Facts").click();
    await expect(group(page, "Services").getByRole("listitem")).toHaveText(["Roofs", "Skylights", "Siding"]);
  });

  test("a field can be emptied", async ({ page }) => {
    await seedClients(page, [ACORN]);
    await edit(page, "acorn");
    await box(page, "Own phone").fill("");
    await save(page);
    await expect(group(page, "Own phone")).toContainText("Not added");
  });

  test("explains Facade and Own, and marks Own as never displayed", async ({ page }) => {
    await seedClients(page, [BIRCH]);
    await edit(page, "birch");
    await expect(box(page, "Facade email")).toHaveAccessibleDescription(/Royal Bully phone or email that forwards to the client and can be tracked\./);
    await expect(group(page, "Facade phones")).toContainText("A Royal Bully phone or email that forwards");
    for (const label of ["Own phone", "Own email"]) {
      await expect(box(page, label)).toHaveAccessibleDescription(/Never displayed.*never displayed in content\./);
    }
    await expect(page.getByText("Never displayed", { exact: true })).toHaveCount(2);
  });
});

test.describe("leaving an edit", () => {
  test("moving between tabs keeps the typing, by link and by back", async ({ page }) => {
    await seedClients(page, [BIRCH]);
    await edit(page, "birch");
    await box(page, "Own phone").fill("555-0120");
    await tab(page, "Owner").click();
    await expect(leaveDialog(page)).toBeHidden();
    await box(page, "Name").fill("Bo Birch");
    await page.goBack();
    await expect(box(page, "Own phone")).toHaveValue("555-0120");
    await tab(page, "Owner").click();
    await expect(box(page, "Name")).toHaveValue("Bo Birch");
  });

  test("Cancel changes nothing, and asks only when something was typed", async ({ page }) => {
    await seedClients(page, [ACORN]);
    await edit(page, "acorn", "owner");
    await press(page, "Cancel");
    await expect(page).toHaveURL(/\/acorn\/details\?tab=owner$/);

    await page.getByRole("link", { name: "Edit" }).click();
    await box(page, "Name").fill("Someone Else");
    await press(page, "Cancel");
    await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
    await expect(box(page, "Name")).toHaveValue("Someone Else");
    await press(page, "Cancel");
    await leaveDialog(page).getByRole("button", { name: "Leave" }).click();
    await expect(group(page, "Name")).toContainText("Not added");
    await page.reload();
    await expect(group(page, "Name")).toContainText("Not added");
  });

  test("the sidebar and back ask when something was typed", async ({ page }) => {
    await seedClients(page, [ACORN]);
    await page.goto("/v2/clients/acorn/details");
    await page.getByRole("link", { name: "Edit" }).click();
    await press(page, "Add service");
    await box(page, "Service 1").fill("Roofs");
    for (const go of [
      () => sidebar(page).getByRole("link", { name: "Overview" }).click(),
      () => sidebar(page).getByRole("link", { name: "Details" }).click(),
      () => page.goBack(),
    ]) {
      await go();
      await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
      await expect(box(page, "Service 1")).toHaveValue("Roofs");
    }
  });

  test("saving a client that was just deleted elsewhere doesn't bring it back", async ({ page }) => {
    await seedClients(page, [ACORN, BIRCH]);
    await edit(page, "acorn");
    await box(page, "Own phone").fill("555-0120");
    // Another tab's delete, queued right behind the first thing the save does.
    await page.evaluate(() => {
      const get = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (key) {
        IDBObjectStore.prototype.get = get;
        const request = get.call(this, key);
        const { name, transaction } = this;
        transaction.db.transaction(name, "readwrite").objectStore(name).delete("acorn");
        return request;
      };
    });
    await save(page);
    await expect(page).toHaveURL(/\/acorn\/details(\?|$)|\/details\/edit/);
    await page.waitForTimeout(500);
    await page.goto("/v2/clients/birch");
    await page.goto("/v2/clients/acorn");
    await expect(page.getByRole("heading", { name: "This client doesn't exist" })).toBeVisible();
  });

  test("typing undone, or a blank row, doesn't ask", async ({ page }) => {
    await seedClients(page, [ACORN]);
    await edit(page, "acorn");
    await box(page, "Own phone").fill("555-0120");
    await box(page, "Own phone").fill("555-0199");
    // Spaces around the text aren't saved, so they aren't a change.
    await box(page, "Stage company name").fill("Acorn Roofing  ");
    await press(page, "Add service");
    await press(page, "Add Facade phone");
    await press(page, "Cancel");
    await expect(page).toHaveURL(/\/acorn\/details\?tab=facts$/);
  });
});

test.describe("problems", () => {
  const NAME = "Add a legal or stage company name.";
  const EMAIL = "Enter an email address like name@example.com.";
  const LINK = "Enter a link like https://example.com.";
  const COLOR = "Enter a color like #1A2B3C.";

  for (const [label, bad, good, message] of [
    ["Facade email", "not-an-email", "a@example.com", EMAIL],
    ["Own email", "two@@example.com", "b@example.com", EMAIL],
    ["Own email", "two..dots@example.com", "two.dots@example.com", EMAIL],
    ["Facade email", "a@-example.com", "a@my-example.com", EMAIL],
    ["Website", "not a link", "example.com", LINK],
    ["Website", "https://-example.com", "my-example.com", LINK],
  ]) {
    test(`a bad ${label}, ${bad}, is refused beside the field, and nothing is lost`, async ({ page }) => {
      await seedClients(page, [ACORN]);
      await edit(page, "acorn");
      await box(page, "Own phone").fill("555-0150");
      await box(page, label).fill(bad);
      await box(page, "Own phone").focus();
      // Caught as the person moves on.
      await expect(box(page, label)).toHaveAccessibleDescription(new RegExp(message.replace(/[.]/g, "\\.")));
      await save(page);
      await expect(box(page, label)).toBeFocused();
      await expect(box(page, label)).toHaveValue(bad);
      await expect(box(page, "Own phone")).toHaveValue("555-0150");
      await expect(page).toHaveURL(/\/details\/edit/);

      await box(page, label).fill(good);
      await expect(page.getByText(message)).toBeHidden();
      await save(page);
      await expect(group(page, label)).toContainText(good);
      await expect(group(page, "Own phone")).toContainText("555-0150");
    });
  }

  test("a save opens the tab with the first problem and puts the person at it", async ({ page }) => {
    await seedClients(page, [BIRCH]);
    await edit(page, "birch", "brand");
    await press(page, "Add color");
    await box(page, "Color 1").fill("#123456");
    await press(page, "Add color");
    await box(page, "Color 2").fill("blue");
    await tab(page, "Facts").click();
    await box(page, "Legal company name").fill("");
    await tab(page, "Style").click();
    await box(page, "Reel instructions").fill("Keep me");
    await save(page);

    await expect(page).toHaveURL(/\?tab=facts$/);
    await expect(box(page, "Legal company name")).toBeFocused();
    await expect(box(page, "Legal company name")).toHaveAccessibleDescription(NAME);
    await box(page, "Legal company name").fill("Birch Plumbing");
    await save(page);

    await expect(page).toHaveURL(/\?tab=brand$/);
    await expect(box(page, "Color 2")).toBeFocused();
    await expect(box(page, "Color 2")).toBeInViewport();
    await expect(box(page, "Color 2")).toHaveAccessibleDescription(COLOR);
    await expect(box(page, "Color 1")).toHaveAccessibleDescription("");
    await expect(box(page, "Color 2")).toHaveValue("blue");
    await box(page, "Color 2").fill("#ABCDEF");
    await save(page);
    await expect(group(page, "Colors").getByRole("listitem")).toHaveText(["#123456", "#ABCDEF"]);
    await tab(page, "Style").click();
    await expect(group(page, "Reel instructions")).toContainText("Keep me");
  });

  for (const why of ["broken", "full"] as const) {
    test(`a failed save (${why}) says why, keeps everything, and works on the next try`, async ({ page }) => {
      await seedClients(page, [BIRCH]);
      await edit(page, "birch");
      await box(page, "Stage company name").fill("Birch Co");
      await press(page, "Add city");
      await box(page, "City 1").fill("Sampleville");
      await tab(page, "Style").click();
      await box(page, "Reel instructions").fill("Show the van");
      await failStorage(page, "save", why);
      await save(page);
      await expect(page.getByRole("alert")).toContainText(
        why === "full" ? "no room left" : "couldn't save the client",
      );
      await expect(box(page, "Reel instructions")).toHaveValue("Show the van");
      await tab(page, "Facts").click();
      await expect(box(page, "Stage company name")).toHaveValue("Birch Co");
      await expect(box(page, "City 1")).toHaveValue("Sampleville");
      await press(page, "Cancel");
      await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();

      await allowStorage(page);
      await save(page);
      await expect(group(page, "Stage company name")).toContainText("Birch Co");
      await page.reload();
      await expect(group(page, "Cities served")).toContainText("Sampleville");
    });
  }
});
