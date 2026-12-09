// What every journey needs: signing in as a seeded teammate, proof screenshots, the fake's log.
// A journey takes a screenshot with `shot` at each step a person would look at. The check fails a
// journey that passes without one, and a screen no journey took one on: tests/proof/proof.ts.
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { z } from "zod";

export type Who = "owner" | "admin" | "member" | "outsider";
export const FAKE = "http://127.0.0.1:54400";

/** A screenshot of the journey's page, or of another page it opened, such as a second person's. */
type Shoot = (name: string, of?: Page) => Promise<void>;

export const test = base.extend<{ shot: Shoot }>({
  shot: async ({ page }, provide, info) => {
    const taken: { name: string; file: string; screen: string }[] = [];
    await provide(async (name, of = page) => {
      const file = info.outputPath(`${String(taken.length + 1).padStart(2, "0")}-${name}.png`);
      await of.screenshot({ path: file, fullPage: false });
      taken.push({ name, file, screen: new URL(of.url()).pathname });
    });
    // The proof reporter reads this list: tests/proof/reporter.ts.
    await info.attach("proof", { body: JSON.stringify(taken), contentType: "application/json" });
  },
});
export { expect };

export async function signIn(page: Page, who: Who) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(`${who}@campaign-forge.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in" }).click();
  // Signed in is when the app moves on. A journey that goes elsewhere before that isn't signed in yet.
  await expect(page).toHaveURL(/\/dashboard$/);
}

export const unique = (name: string) => `${name} ${crypto.randomUUID().slice(0, 6)}`;

/** A toast with this text appeared. */
export const toasted = (page: Page, text: string | RegExp) =>
  expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();

const Requests = z.array(
  z.object({ method: z.string(), path: z.string(), body: z.unknown().optional() }),
);

/** What the fake ElevenLabs has been asked since the last reset. */
export async function fakeRequests() {
  const res = await fetch(`${FAKE}/__requests`);
  return Requests.parse(await res.json());
}

export const resetFake = () => fetch(`${FAKE}/__reset`);

/** The image is on screen and its file actually came back from storage. */
export async function expectLoaded(img: Locator) {
  await expect(img).toBeVisible();
  await expect
    .poll(() => img.evaluate((el) => el instanceof HTMLImageElement && el.naturalWidth > 0))
    .toBe(true);
}
