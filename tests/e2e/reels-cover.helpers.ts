// What the Cover journeys need beyond helpers.ts: a reel's step, a mouse drag, and a see-through hook image.
import { deflateSync } from "node:zlib";
import { expect, type Locator, type Page } from "@playwright/test";

/** Opens one of Riverside Roofing's reels. A finished reel opens on Finish, one part-way on the step it stopped at. */
export const openReel = (page: Page, id: string) => page.goto(`/v2/clients/riverside-roofing/reels/${id}`);

/** The list of five steps on the left of a reel. */
export const steps = (page: Page) => page.getByRole("navigation", { name: "Steps" });

/** Goes to a step from the list on the left and waits for its heading. */
export async function toStep(page: Page, title: "Words" | "Cover" | "Video" | "Overlay" | "Finish") {
  const n = ["Words", "Cover", "Video", "Overlay", "Finish"].indexOf(title) + 1;
  await steps(page).getByRole("button", { name: new RegExp(title) }).click();
  await expect(page.getByRole("heading", { level: 2, name: `${String(n)}. ${title}` })).toBeVisible();
}

/**
 * Presses the mouse on the middle of something, moves it by dx and dy in small steps, and lets go, as a person drags.
 * The mouse needs a place on the screen, so this reads where the thing is once it's visible.
 */
export async function dragBy(page: Page, thing: Locator, dx: number, dy: number) {
  await expect(thing).toBeVisible();
  const box = await thing.boundingBox();
  if (!box) throw new Error("Nothing on the screen to drag");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 12 });
  await page.mouse.up();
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

// Block capitals, 5 wide and 7 tall, for the letters the hook uses.
const GLYPHS: Record<string, string[]> = {
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

/**
 * A see-through PNG the size of a reel's frame (9:16), as a designer would export a hook: yellow block letters with a
 * dark outline in the upper part, and nothing else, so everything around the lettering is transparent.
 */
export function seeThroughHook(name: string, lines = ["FREE ROOF", "CHECK"]) {
  const width = 360;
  const height = 640;
  const cell = 6;
  const outline = 3;
  const fill = new Uint8Array(width * height);
  lines.forEach((line, row) => {
    const cols = line.length * 6 - 1;
    const left = Math.round((width - cols * cell) / 2);
    const top = 150 + row * 9 * cell;
    [...line].forEach((ch, i) => {
      const glyph = GLYPHS[ch] ?? GLYPHS[" "]!;
      glyph.forEach((bits, gy) =>
        [...bits].forEach((bit, gx) => {
          if (bit !== "1") return;
          for (let y = 0; y < cell; y++)
            for (let x = 0; x < cell; x++) fill[(top + gy * cell + y) * width + left + (i * 6 + gx) * cell + x] = 1;
        }),
      );
    });
  });
  const near = (x: number, y: number) => {
    for (let dy = -outline; dy <= outline; dy++)
      for (let dx = -outline; dx <= outline; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && fill[ny * width + nx]) return true;
      }
    return false;
  };
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = y * (width * 4 + 1) + 1 + x * 4;
      if (fill[y * width + x]) rows.set([250, 204, 21, 255], at);
      else if (near(x, y)) rows.set([17, 17, 17, 255], at);
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const buffer = Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
  return { name, mimeType: "image/png", buffer };
}
