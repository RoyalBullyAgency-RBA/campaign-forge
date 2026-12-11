// The prototype bar's Cases panel: what made-up data never runs into by itself, switched on for the next Generate or
// Save. The real build reaches the same cases through its fakes of Leonardo and ElevenLabs, a second teammate's save,
// and a voice changed in the Profile. The panel isn't part of the app, so it's closed again before any screenshot.
import { expect, type Locator, type Page } from "@playwright/test";
import { prototypeBar } from "./helpers";

async function withCases(page: Page, act: (panel: Page) => Promise<void>) {
  await prototypeBar(page).getByRole("button", { name: /^Cases/ }).click();
  await act(page);
  await page.getByRole("button", { name: "Close cases" }).click();
  await expect(page.getByRole("button", { name: "Close cases" })).toBeHidden();
}

/** How the next clip's Generate goes: Works, Leonardo fails, Lines heard wrong, Tab closed halfway. */
export const nextClip = (page: Page, how: "Leonardo fails" | "Lines heard wrong" | "Tab closed halfway") =>
  withCases(page, async () => {
    const button = page.getByRole("group", { name: "The next clip you generate" }).getByRole("button", { name: how });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  });

/** A teammate saves the step first, so the next Save or Looks good comes after theirs. */
export const teammateSavesFirst = (page: Page) =>
  withCases(page, async () => {
    const button = page.getByRole("group", { name: "The next save" }).getByRole("button", { name: /saved first$/ });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  });

/** Someone gives the first person with a voice another voice in the client's Profile. */
export const voiceChangedInProfile = (page: Page) => withCases(page, (p) => p.getByRole("button", { name: /^Give / }).click());

/** Opens the finished hail reel on its Video step: three made clips, the second and third each starting where the one before ends. */
export async function openVideo(page: Page) {
  await page.goto("/v2/clients/riverside-roofing/reels/reel-hail");
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: /Video/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "3. Video" })).toBeVisible();
  await expect(clips(page)).toHaveCount(3);
}

/** Every clip card, in order. */
export const clips = (page: Page) => page.getByRole("list", { name: "Clips, in order" }).locator(":scope > li");

/** One clip's card, counting from 1 as the page does. */
export const clip = (page: Page, n: number) => clips(page).nth(n - 1);

/** The strip on a clip's card that says where its take is, or what went wrong. */
export const takeStrip = (card: Locator) => card.getByRole("status");

/** The page scrolls so this sits in the middle of the window, as a person scrolls to what they're looking at. */
export const centre = (target: Locator) => target.evaluate((el) => el.scrollIntoView({ block: "center" }));
