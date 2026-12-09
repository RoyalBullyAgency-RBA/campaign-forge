// What every journey through the frozen prototype needs: proof screenshots, and a few ways in.
// A journey takes a screenshot with `shot` at each step a person would look at. The proof reporter
// (tests/proof/reporter.ts) lists them in .proof/proof.json.
// The prototype keeps everything in memory, so each journey's own page load starts from the seed data.
import { deflateSync } from "node:zlib";
import { expect, test as base, type Locator, type Page } from "@playwright/test";

/** A screenshot of the journey's page, or of another page it opened. */
type Shoot = (name: string, of?: Page) => Promise<void>;

/** The prototype's own strip along the bottom (View as, Reset). It isn't part of the app. */
const BAR = '[aria-label="Prototype controls"]';

/** Every fade and slide on the page has ended and every image has come in, so what's shown is what a person ends up looking at. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter((a) => Number(a.effect?.getComputedTiming().endTime) !== Infinity);
    const loading = [...document.images]
      .filter((img) => !img.complete)
      .map(
        (img) =>
          new Promise((done) => {
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          }),
      );
    await Promise.allSettled([...ending.map((a) => a.finished), ...loading]);
  });

const HIDE = "proof-hide-prototype-bar";

/**
 * Hides the prototype bar for the picture, or puts it back. A style rule rather than the element's own style,
 * so a bar the app draws again in the meantime is hidden too.
 */
const bar = (page: Page, shown: boolean) =>
  page.evaluate(
    ([selector, id, show]) => {
      document.getElementById(id)?.remove();
      if (show) return;
      const style = document.createElement("style");
      style.id = id;
      style.textContent = `${selector}{visibility:hidden!important}`;
      document.head.append(style);
    },
    [BAR, HIDE, shown] as const,
  );

export const test = base.extend<{ shot: Shoot }>({
  shot: async ({ page }, provide, info) => {
    const taken: { name: string; file: string; screen: string }[] = [];
    await provide(async (name, of = page) => {
      const file = info.outputPath(`${String(taken.length + 1).padStart(2, "0")}-${name}.png`);
      // Every screen of the prototype draws its bar, so once it's there the app has drawn the page.
      await expect(of.locator(BAR)).toBeAttached();
      await settled(of);
      await bar(of, false);
      try {
        await expect(of.locator(BAR)).toBeHidden();
        await of.screenshot({ path: file, fullPage: false });
      } finally {
        await bar(of, true);
      }
      taken.push({ name, file, screen: new URL(of.url()).pathname });
    });
    // The proof reporter reads this list: tests/proof/reporter.ts.
    await info.attach("proof", { body: JSON.stringify(taken), contentType: "application/json" });
  },
});
export { expect };

/** The prototype bar, for setting a journey up. Never in a screenshot: `shot` hides it. */
export const prototypeBar = (page: Page) => page.getByRole("region", { name: "Prototype controls" });

/** Sees the app as someone else, with the prototype bar's View as. */
export async function viewAs(page: Page, who: "Owner" | "Admin" | "Member" | "Not staff") {
  const button = prototypeBar(page).getByRole("group", { name: "View as" }).getByRole("button", { name: who, exact: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

/** A toast with this text appeared. */
export const toasted = (page: Page, text: string | RegExp) =>
  expect(page.locator("[data-sonner-toast]").filter({ hasText: text }).first()).toBeVisible();

/** The page's title: on a client's pages, its name and its tags. */
export const pageHeading = (page: Page) => page.getByRole("heading", { level: 1 });

/** A section of a page, found by its heading: Invite links, Business, People. */
export const section = (page: Page, heading: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { level: 2, name: heading, exact: true }) });

/** One person's card on a client's Profile, by the heading it shows: "Dale Whitaker", "Editing Dale Whitaker", "New person". */
export const personCard = (page: Page, heading: string) =>
  page.locator("div.rounded-lg.bg-card").filter({ has: page.getByRole("heading", { level: 3, name: heading, exact: true }) });

/** Jumps the Profile to one of its sections with the list beside it. */
export async function profileSection(page: Page, name: "Business" | "Brand" | "People" | "Reference objects") {
  await page.getByRole("navigation", { name: "Profile sections" }).getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await expect(section(page, name).getByRole("heading", { level: 2 })).toBeInViewport();
}

/** Picks an option from an open list: a role, a voice model. */
export async function choose(page: Page, combobox: Locator, option: string) {
  await combobox.click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await expect(combobox).toHaveText(option);
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Buffer) => {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

/** A 96 px square PNG in one colour, with a lighter band across it, so a picked photo shows as something. */
function png([r, g, b]: [number, number, number]) {
  const size = 96;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    const band = y > size / 3 && y < (size * 2) / 3;
    for (let x = 0; x < size; x++) {
      const at = y * (size * 3 + 1) + 1 + x * 3;
      rows.set(band ? [Math.min(255, r + 90), Math.min(255, g + 90), Math.min(255, b + 90)] : [r, g, b], at);
    }
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

const COLOURS: [number, number, number][] = [
  [30, 58, 138],
  [180, 83, 9],
  [21, 128, 61],
  [126, 34, 206],
  [190, 18, 60],
];

/** Image files as a person picks them in the file chooser, each a different colour. */
export const images = (...names: string[]) =>
  names.map((name, i) => ({ name, mimeType: "image/png", buffer: png(COLOURS[i % COLOURS.length]!) }));

/** A short WAV of a tone, standing in for a recording of someone talking. */
export function recording(name: string) {
  const rate = 8000;
  const samples = rate * 2;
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
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 8000), 44 + i * 2);
  return { name, mimeType: "audio/wav", buffer: wav };
}

/** Clicks a control that opens the file chooser and picks these files in it. */
export async function pickFiles(page: Page, opener: Locator, files: { name: string; mimeType: string; buffer: Buffer }[]) {
  const chooser = page.waitForEvent("filechooser");
  await opener.click();
  await (await chooser).setFiles(files);
}
