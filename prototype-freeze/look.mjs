// Throwaway: screenshots of the cover previews and the Overlay step. node prototype-freeze/look.mjs
import { chromium } from "@playwright/test";
const base = "http://localhost:8090/v2/clients/riverside-roofing/reels";
const out = "C:/Users/Anon/scratch/proto-edit/shots";
const browser = await chromium.launch();
const errors = [];
for (const [w, h] of [[1366, 768], [1920, 1080]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
  const nav = (name) => page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name }).click();
  await page.goto(`${base}/reel-cricket`, { waitUntil: "networkidle" });
  await nav("Cover");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/d6-cover-${w}.png`, fullPage: true });
  await page.goto(`${base}/reel-hail`, { waitUntil: "networkidle" });
  await nav("Overlay");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/d6-overlay-${w}.png`, fullPage: true });
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no errors");
