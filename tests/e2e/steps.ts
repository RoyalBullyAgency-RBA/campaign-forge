// What the journeys do often: sign in as a person does, and find a part of the page.
import type { Locator, Page } from "@playwright/test";

import type { Account } from "../team";
import { expect } from "./fixtures";

/** Signs in on the sign-in page, with the account's own password unless another is given. */
export async function signIn(page: Page, account: Account, password = account.password) {
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByRole("textbox", { name: "Email" }).fill(account.email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** A toast with this text appeared. */
export const toasted = (page: Page, text: string | RegExp) =>
  expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();

/** The page's title. */
export const pageHeading = (page: Page): Locator => page.getByRole("heading", { level: 1 });

/** A section of a page, found by its heading: Account, Password. */
export const section = (page: Page, heading: string): Locator =>
  page
    .locator("section")
    .filter({ has: page.getByRole("heading", { level: 2, name: heading, exact: true }) });

/** What the app last copied, pasted as the person who clicked "copy" would. */
export const pasted = (page: Page): Promise<string> =>
  page.evaluate(() => navigator.clipboard.readText());

/** A role picker's choices, once it's opened. */
export const choices = (page: Page): Locator => page.getByRole("option");

/** A person's card on a client's Profile, found by its heading: "Nora Lindqvist", "New person". */
export const personCard = (page: Page, heading: string): Locator =>
  page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { level: 3, name: heading, exact: true }) });

/**
 * A reference object's row on a client's Profile, found by its heading: "Roof cricket", or, open,
 * "New object" and "Editing Roof cricket".
 */
export const objectRow = (page: Page, heading: string): Locator =>
  section(page, "Reference objects")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: heading, exact: true }) });
