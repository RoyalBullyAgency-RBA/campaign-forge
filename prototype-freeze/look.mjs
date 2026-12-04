// Throwaway: screenshots of the app views on Cover and Overlay. node prototype-freeze/look.mjs
import { chromium } from "@playwright/test";
const base = "http://localhost:8090/v2/clients/riverside-roofing/reels";
const out = "C:/Users/Anon/scratch/proto-edit/shots";
const browser = await chromium.launch();
const errors = [];
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
const nav = (name) => page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name }).click();
const pick = (name) => page.getByRole("radio", { name, exact: true }).first().click();
const crop = async (name) => {
  await page.waitForTimeout(400);
  const col = page.getByRole("radiogroup", { name: "How it's shown" }).locator("xpath=ancestor::div[contains(@class,'md:sticky')][1]");
  await col.screenshot({ path: `${out}/d7-${name}.png` });
};
await page.goto(`${base}/reel-cricket`, { waitUntil: "networkidle" });
await nav("Cover");
// double-click the hook: nothing should get selected
const img = page.getByRole("img", { name: /in the cover/ });
const b = await img.boundingBox();
await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height * 0.22);
await page.setViewportSize({ width: 1366, height: 1100 });
console.log("selected after double-click:", JSON.stringify(await page.evaluate(() => String(getSelection()))));
await crop("cover-edit");
for (const app of ["Instagram", "YouTube"]) {
  await pick(app);
  await crop(`cover-${app}-profile`);
  await pick("Playing");
  await crop(`cover-${app}-playing`);
  await pick(app === "Instagram" ? "Profile grid" : "Shorts tab");
}
await page.goto(`${base}/reel-hail`, { waitUntil: "networkidle" });
await nav("Overlay");
await pick("Throughout");
for (const app of ["Facebook", "TikTok", "YouTube"]) {
  await pick(app);
  await crop(`overlay-${app}`);
}
await browser.close();
console.log(errors.length ? errors.join("\n") : "no errors");
