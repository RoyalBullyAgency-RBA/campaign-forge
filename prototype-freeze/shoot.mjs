// Throwaway: screenshots every screen of the frozen reels prototype.
// Run from the worktree root with the dev server on :8090: node prototype-freeze/shoot.mjs
import { chromium } from "@playwright/test";

const base = "http://localhost:8090/v2/clients/riverside-roofing";
const out = "prototype-freeze/screens";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

const shot = async (name) => {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
};

await page.goto(`${base}/reels`);
await shot("00-reels-list");

// The finished reel: every step is reachable.
await page.goto(`${base}/reels/reel-hail`);
const steps = ["Words", "Starting frame", "Video", "Voice", "Finish"];
for (const [i, title] of steps.entries()) {
  await page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name: title }).click();
  await shot(`0${i + 1}-${title.toLowerCase().replace(/ /g, "-")}`);
}

// A reel stopped partway: locked steps show.
await page.goto(`${base}/reels/reel-cricket`);
await shot("06-in-progress");

await page.goto(`${base}/settings`);
await shot("07-client-settings");

await browser.close();
console.log(errors.length ? `Page errors:\n${errors.join("\n")}` : "No page errors.");
