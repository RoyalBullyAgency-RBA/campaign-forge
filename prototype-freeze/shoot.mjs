// Throwaway: screenshots every screen of the frozen prototype, 1440 wide, each as tall as its page.
// Run from the worktree root with the dev server on :8090 (bun run prototype): node prototype-freeze/shoot.mjs
// The prototype bar is hidden, and the window is stretched to the page's height so sticky bars sit where they belong.
import { chromium } from "@playwright/test";

const root = "http://localhost:8090/v2";
const client = `${root}/clients/riverside-roofing`;
const out = "prototype-freeze/screens";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));

const open = async (url) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: '[aria-label="Prototype controls"]{display:none!important}' });
};
const shot = async (name) => {
  await page.waitForTimeout(1200);
  // The Profile scrolls inside its own box; let it grow so the whole page shows.
  await page.addStyleTag({ content: "[data-profile-scroll]{overflow:visible!important;max-height:none!important;height:auto!important} html,body,#root{height:auto!important;overflow:visible!important}" });
  const h = await page.evaluate(() => Math.max(document.scrollingElement.scrollHeight, ...[...document.querySelectorAll("*")].map((e) => e.getBoundingClientRect().bottom)));
  await page.setViewportSize({ width: 1440, height: Math.max(900, h) });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
};
const step = (name) => page.getByRole("navigation", { name: "Steps" }).getByRole("button", { name }).first().click();

// Agency
await open(`${root}/dashboard`);
await shot("01-dashboard");
await open(`${root}/clients`);
await shot("02-clients");
await open(`${root}/settings/account`);
await shot("03-settings-account");
await open(`${root}/settings/team`);
await shot("04-settings-team");

// One client
await open(`${client}/profile`);
await shot("05-profile");
await open(`${client}/settings`);
await shot("06-client-settings");
await open(`${client}/reels`);
await shot("07-reels");

// A finished reel: every step is reachable.
await open(`${client}/reels/reel-hail`);
for (const [i, s] of ["Words", "Cover", "Video", "Overlay", "Finish"].entries()) {
  await step(s);
  await shot(`${String(8 + i).padStart(2, "0")}-reel-${s.toLowerCase()}`);
}

// A reel stopped at Cover: the steps after it are locked.
await open(`${client}/reels/reel-cricket`);
await shot("13-reel-in-progress");

await browser.close();
console.log(errors.length ? `Page errors:\n${errors.join("\n")}` : "No page errors.");
