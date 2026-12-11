// Opens the prototype's pages once before any journey, so the dev server has already put each page's code
// together. Without it, the first journey to reach a page waits on that, and on a busy machine runs out of time.
import { chromium, type FullConfig } from "@playwright/test";

const PAGES = [
  "/v2/dashboard",
  "/v2/clients",
  "/v2/settings/team",
  "/v2/clients/riverside-roofing/profile",
  "/v2/clients/riverside-roofing/settings",
  "/v2/clients/riverside-roofing/reels",
  "/v2/clients/riverside-roofing/reels/reel-hail",
];

export default async function warmUp(config: FullConfig) {
  const base = config.projects[0]?.use.baseURL;
  if (!base) throw new Error("The journeys' config has no baseURL to warm up.");
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const path of PAGES) {
      await page.goto(base + path);
      // Every screen draws the prototype's bar, so once it's there the page's code has loaded.
      await page.locator('[aria-label="Prototype controls"]').waitFor({ state: "attached", timeout: 120_000 });
    }
  } finally {
    await browser.close();
  }
}
