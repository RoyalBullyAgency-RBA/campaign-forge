// Files a journey picks in the browser's file chooser, made as it runs: a logo or a photo is a
// small PNG of stripes, and a file that isn't an image is a few lines of text.
import type { Locator, Page } from "@playwright/test";
import { crc32, deflateSync } from "node:zlib";

/** A file as the file chooser takes it. */
export type Picked = { name: string; mimeType: string; buffer: Buffer };

type Rgb = readonly [number, number, number];

type Stripes = readonly [Rgb, Rgb];

const BLUE: Stripes = [
  [37, 56, 140],
  [124, 150, 230],
];
const ORANGE: Stripes = [
  [196, 92, 20],
  [250, 170, 90],
];

const GREEN: Stripes = [
  [24, 128, 64],
  [110, 215, 150],
];

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/** A 96×48 PNG of three stripes, dark, light, dark. */
function png([dark, light]: Stripes): Buffer {
  const width = 96;
  const height = 48;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bits per channel
  header.writeUInt8(2, 9); // RGB
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const [r, g, b] = y >= height / 3 && y < (2 * height) / 3 ? light : dark;
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) row.set([r, g, b], 1 + x * 3);
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Logos with these names, each a PNG of stripes: blue, then orange, then blue again. */
export const logos = (...names: string[]): Picked[] =>
  names.map((name, at) => ({
    name,
    mimeType: "image/png",
    buffer: png(at % 2 === 0 ? BLUE : ORANGE),
  }));

/** Photos with these names, each a PNG of stripes: blue, then orange, then green, and round again. */
export const photos = (...names: string[]): Picked[] =>
  names.map((name, at) => ({
    name,
    mimeType: "image/png",
    buffer: png([BLUE, ORANGE, GREEN][at % 3] ?? BLUE),
  }));

/** A file that isn't an image, whatever its name says. */
export const notAnImage = (name: string): Picked => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from("%PDF-1.7\n% A price list, not a logo.\n"),
});

/** Picks these files in the file chooser that the button opens. */
export async function pickFiles(page: Page, opener: Locator, files: Picked[]): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await opener.click();
  await (await chooser).setFiles(files);
}

/** A WAV of a third of a second of a quiet tone, as a recording a person would pick. */
function wav(): Buffer {
  const rate = 8000;
  const samples = Math.round(rate / 3);
  const data = Buffer.alloc(44 + samples);
  data.write("RIFF", 0, "ascii");
  data.writeUInt32LE(36 + samples, 4);
  data.write("WAVEfmt ", 8, "ascii");
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); // PCM
  data.writeUInt16LE(1, 22); // mono
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate, 28);
  data.writeUInt16LE(1, 32);
  data.writeUInt16LE(8, 34); // bits per sample
  data.write("data", 36, "ascii");
  data.writeUInt32LE(samples, 40);
  for (let at = 0; at < samples; at += 1) {
    data.writeUInt8(128 + Math.round(20 * Math.sin((2 * Math.PI * 220 * at) / rate)), 44 + at);
  }
  return data;
}

/** Recordings with these names, each a short WAV of a tone. */
export const recordings = (...names: string[]): Picked[] =>
  names.map((name) => ({ name, mimeType: "audio/wav", buffer: wav() }));

/** A file that's called a recording but holds no sound, whatever its name says. */
export const notAudio = (name: string): Picked => ({
  name,
  mimeType: "audio/mpeg",
  buffer: Buffer.from("Notes from the call with Marisol, not a recording of it.\n"),
});

/**
 * A 240×320 PNG of a scene, wider than a reel's 9:16 frame, so moving and zooming it in the frame
 * shows: a sky over ground, a sun off to the left and a row of posts, in this hue (0–360).
 */
function scene(hue: number): Buffer {
  const width = 240;
  const height = 320;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bits per channel
  header.writeUInt8(2, 9); // RGB
  const tint = (light: number): Rgb => {
    const turn = (hue / 360) * 2 * Math.PI;
    return [
      Math.round(light * (0.6 + 0.4 * Math.cos(turn))),
      Math.round(light * (0.6 + 0.4 * Math.cos(turn - 2.1))),
      Math.round(light * (0.6 + 0.4 * Math.cos(turn + 2.1))),
    ];
  };
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const sun = (x - 70) ** 2 + (y - 90) ** 2 < 32 ** 2;
      const post = y > 190 && y < 260 && x % 40 < 8;
      const ground = y >= 200;
      const [r, g, b]: Rgb = sun
        ? [250, 214, 90]
        : post
          ? [40, 30, 24]
          : ground
            ? tint(110 - Math.round((y - 200) / 4))
            : tint(250 - Math.round(y / 2));
      row.set([r, g, b], 1 + x * 3);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Pictures with these names, each a PNG of a scene in a hue its name picks. */
export const scenes = (...names: string[]): Picked[] =>
  names.map((name) => ({
    name,
    mimeType: "image/png",
    buffer: scene([...name].reduce((hue, letter) => (hue * 31 + letter.charCodeAt(0)) % 360, 0)),
  }));

/** Block capitals five cells wide and seven tall, for the words a journey's lettering says. */
const LETTERS: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01110 10001 10000 10000 10000 10001 01110",
  E: "11111 10000 10000 11110 10000 10000 11111",
  F: "11111 10000 10000 11110 10000 10000 10000",
  H: "10001 10001 10001 11111 10001 10001 10001",
  I: "11111 00100 00100 00100 00100 00100 11111",
  J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
};

/**
 * A see-through PNG the size of a reel's 9:16 frame, as a designer exports a hook: these lines in
 * yellow block capitals with a dark edge, in the upper part, and nothing anywhere else.
 */
function seeThrough(lines: string[]): Buffer {
  const width = 360;
  const height = 640;
  const cell = 6;
  const edge = 2;
  const solid = new Uint8Array(width * height);
  lines.forEach((line, row) => {
    const left = Math.round((width - (line.length * 6 - 1) * cell) / 2);
    const top = 140 + row * 9 * cell;
    [...line].forEach((letter, at) => {
      (LETTERS[letter] ?? "").split(" ").forEach((bits, y) => {
        [...bits].forEach((bit, x) => {
          if (bit !== "1") return;
          for (let dy = 0; dy < cell; dy += 1) {
            for (let dx = 0; dx < cell; dx += 1) {
              solid[(top + y * cell + dy) * width + left + (at * 6 + x) * cell + dx] = 1;
            }
          }
        });
      });
    });
  });
  const near = (x: number, y: number) => {
    for (let dy = -edge; dy <= edge; dy += 1) {
      for (let dx = -edge; dx <= edge; dx += 1) {
        if (solid[(y + dy) * width + x + dx]) return true;
      }
    }
    return false;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8); // bits per channel
  header.writeUInt8(6, 9); // RGBA
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 4);
    for (let x = 0; x < width; x += 1) {
      if (solid[y * width + x]) row.set([250, 204, 21, 255], 1 + x * 4);
      else if (y >= edge && x >= edge && y < height - edge && x < width - edge && near(x, y)) {
        row.set([17, 17, 17, 255], 1 + x * 4);
      }
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A hook's lettering with this name, saying these lines, on a see-through background. */
export const lettering = (name: string, ...lines: string[]): Picked => ({
  name,
  mimeType: "image/png",
  buffer: seeThrough(lines),
});
