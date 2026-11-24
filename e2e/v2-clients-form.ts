// What the specs of a client's details share.
import type { Page } from "@playwright/test";
import { expect } from "./fake-backend";

export const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Details" }).getByRole("link", { name, exact: true });
export const group = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
export const box = (page: Page, label: string) =>
  page.getByRole("textbox", { name: label, exact: true });
export const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
export const save = (page: Page) => press(page, "Save client");

export async function edit(page: Page, id: string, tabKey = "facts") {
  await page.goto(`/v2/clients/${id}/details/edit?tab=${tabKey}`);
  await expect(page.getByRole("heading", { level: 1, name: "Edit details" })).toBeVisible();
}
