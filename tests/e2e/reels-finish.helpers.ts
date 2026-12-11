// What the Overlay and Finish journeys share: the reel's own preview, its steps, and a music track to upload.
import { expect, type Page } from "@playwright/test";

/** Riverside Roofing's finished reel, Three signs of hail damage. It opens at Finish. */
export const HAIL = "/v2/clients/riverside-roofing/reels/reel-hail";

/** The step on show, beside the list of steps. Its preview is the big one; The reel so far is outside it. */
export const stepArea = (page: Page) => page.getByRole("region", { name: "Reel steps" });

/** The reel's preview in the step on show, named by where it is: "The reel, 0:04 of 0:26". */
export const preview = (page: Page) => stepArea(page).getByRole("figure", { name: /^The reel, / });

/**
 * The clip on show in the preview has finished moving to where it was jumped, so its picture is that moment's and not
 * the frame before. Only read, never changed. A jump to a part of the file the browser hasn't loaded waits for it,
 * behind the other players loading the same file, so this can take several seconds.
 */
export const frameShown = (page: Page) =>
  expect
    .poll(() => preview(page).evaluate((figure) => [...figure.querySelectorAll("video.opacity-100")].every((v) => v instanceof HTMLVideoElement && !v.seeking && v.readyState >= 2)), { timeout: 15_000 })
    .toBe(true);

/** The strip of the reel's parts under the preview. */
export const strip = (page: Page) => stepArea(page).getByRole("slider", { name: "Where in the reel" });

/**
 * Scrolls Finish down to its End card rows, so the preview, pinned at the top of the page, shows whole with its strip,
 * its jump buttons and its apps above the step's bar of buttons, which stays at the bottom.
 */
export async function showWholePreview(page: Page) {
  await stepArea(page).getByRole("region", { name: "End card" }).scrollIntoViewIfNeeded();
  await expect(stepArea(page).getByRole("radiogroup", { name: "How it's shown" })).toBeInViewport();
}

/** Opens one of the five steps from the list on the left. */
export async function openStep(page: Page, title: "Words" | "Cover" | "Video" | "Overlay" | "Finish", n: number) {
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: new RegExp(`${title}$`) }).click();
  await expect(stepArea(page).getByRole("heading", { level: 2 })).toHaveText(`${String(n)}. ${title}`);
}

/**
 * A new browser's first page of the prototype. The dev server hands each new browser the app's source files one by
 * one, building each the first time it's asked for, and with other runs sharing the machine the first page of a run
 * has taken over 20 s before anything is drawn.
 */
export const FIRST_LOAD = { timeout: 45_000 };

/**
 * Opens the finished reel at a step, once its clips' real lengths are read, so the preview shows the whole reel.
 * Until then the reel counts each clip at its Length slider (5 s), 0:17 in all. A take's length sits at the end of its
 * file, and the players are already loading the same file, so the browser can hold that read back: up to 11 s seen.
 */
export async function openHail(page: Page, step?: ["Overlay", 4]) {
  await page.goto(HAIL);
  await expect(stepArea(page).getByRole("heading", { level: 2 })).toHaveText("5. Finish", FIRST_LOAD);
  if (step) await openStep(page, ...step);
  await expect(preview(page)).toHaveAccessibleName("The reel, 0:00 of 0:26", { timeout: 20_000 });
}

/** A WAV of a soft chord this many seconds long, standing in for a music track someone uploads. */
export function music(name: string, seconds: number) {
  const rate = 8000;
  const samples = rate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0, "ascii");
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8, "ascii");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "ascii");
  wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const s = [262, 330, 392].reduce((a, f) => a + Math.sin((2 * Math.PI * f * i) / rate), 0);
    wav.writeInt16LE(Math.round(s * 2500), 44 + i * 2);
  }
  return { name, mimeType: "audio/wav", buffer: wav };
}
