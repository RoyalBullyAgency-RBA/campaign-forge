import type { Page } from "@playwright/test";
import { expect, test } from "./fake-backend";
import { expectNoSidewaysScroll, leaveDialog, PHONE, screenshots, sidebar } from "./helpers";
import { expectNowhere } from "./v2-settings-secrets";

test.use({ signedIn: true });

const KEYS = ["made-up-first-Quokka-key", "made-up-second-Narwhal-key"];

const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });
const keyInput = (page: Page) => page.getByLabel(/key$/).and(page.locator("input"));

test.beforeEach(async ({ page }) => {
  await page.goto("/v2/settings/api-keys");
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
});

test("a key is added, replaced and removed, and only its state is ever shown", async ({ page, backend }) => {
  const logged: string[] = [];
  page.on("console", (message) => logged.push(message.text()));
  await expect(page.getByText("saves nothing")).toBeVisible();
  for (const name of ["Leonardo", "ElevenLabs", "Claude"]) {
    await expect(row(page, name)).toContainText("Not connected");
  }
  await expect(page.getByText(/Last changed/)).toHaveCount(0);
  await screenshots(page, "settings-api-keys-none");

  const leonardo = row(page, "Leonardo");
  await leonardo.getByRole("button", { name: "Add Leonardo key" }).click();
  const input = page.getByLabel("Leonardo key", { exact: true });
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("type", "password");
  await expect(input).not.toHaveAttribute("autocomplete", /current-password|new-password/);
  await leonardo.getByRole("button", { name: "Save key" }).click();
  await expect(input).toHaveAccessibleDescription("Enter the key.");

  const before = backend.sent.length;
  await input.fill(KEYS[0]);
  await expectNowhere(page, backend, KEYS, logged, { typed: true });
  await leonardo.getByRole("button", { name: "Save key" }).click();
  await expect(leonardo).toContainText("Connected");
  await expect(leonardo).not.toContainText("Not connected");
  await expect(leonardo).toContainText(/Last changed .*\d{4}/);
  await expect(page.getByText("Leonardo shows as connected. The key wasn't saved.")).toBeVisible();
  await expect(input).toHaveCount(0);
  await expectNowhere(page, backend, KEYS, logged);
  await screenshots(page, "settings-api-keys-one");

  await leonardo.getByRole("button", { name: "Replace Leonardo key" }).click();
  const replacement = page.getByLabel("New Leonardo key");
  await expect(replacement).toHaveValue("");
  await replacement.fill(KEYS[1]);
  await screenshots(page, "settings-api-keys-replacing");
  await replacement.press("Enter");
  await expect(page.getByText("Leonardo shows as replaced. The key wasn't saved.")).toBeVisible();
  await expectNowhere(page, backend, KEYS, logged);

  await leonardo.getByRole("button", { name: "Remove Leonardo key" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Remove the Leonardo key?" });
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(leonardo).not.toContainText("Not connected");
  await leonardo.getByRole("button", { name: "Remove Leonardo key" }).click();
  await confirm.getByRole("button", { name: "Remove key" }).click();
  await expect(leonardo).toContainText("Not connected");
  await expect(leonardo).toContainText("Last changed");
  expect(backend.sent.slice(before)).toEqual([]);

  await leonardo.getByRole("button", { name: "Add Leonardo key" }).click();
  await input.fill(KEYS[0]);
  await leonardo.getByRole("button", { name: "Save key" }).click();
  await expect(leonardo).not.toContainText("Not connected");
  await page.reload();
  await expect(leonardo).toContainText("Not connected");
  await expectNowhere(page, backend, KEYS, logged);
});

test("a typed key is cleared by cancelling, switching, leaving and reloading", async ({ page, backend }) => {
  const logged: string[] = [];
  page.on("console", (message) => logged.push(message.text()));
  const open = async (name: string) => {
    await page.getByRole("button", { name: `Add ${name} key` }).click();
    await expect(keyInput(page)).toHaveCount(1);
    await expect(keyInput(page)).toHaveValue("");
  };

  await open("Leonardo");
  await keyInput(page).fill(KEYS[0]);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expectNowhere(page, backend, KEYS, logged);
  await expect(page.getByRole("button", { name: "Add Leonardo key" })).toBeFocused();

  await open("Leonardo");
  await keyInput(page).fill(KEYS[0]);
  await open("Claude");
  await expectNowhere(page, backend, KEYS, logged);

  await keyInput(page).fill(KEYS[1]);
  await sidebar(page).getByRole("link", { name: "Clients" }).click();
  await leaveDialog(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(keyInput(page)).toHaveValue(KEYS[1]);
  await sidebar(page).getByRole("link", { name: "Clients" }).click();
  await leaveDialog(page).getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/v2\/clients$/);
  await expectNowhere(page, backend, KEYS, logged);

  await page.goBack();
  await open("ElevenLabs");
  await keyInput(page).fill(KEYS[0]);
  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload();
  await expect(row(page, "ElevenLabs")).toContainText("Not connected");
  await expectNowhere(page, backend, KEYS, logged);
});

test("API keys fits a phone", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.getByRole("button", { name: "Add ElevenLabs key" }).click();
  await page.getByLabel("ElevenLabs key", { exact: true }).fill(KEYS[0]);
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Save key" }).click();
  await expect(row(page, "ElevenLabs")).not.toContainText("Not connected");
  await expectNoSidewaysScroll(page);
});
