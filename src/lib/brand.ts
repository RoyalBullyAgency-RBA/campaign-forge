// A client's Brand, as the browser and the server both check it: whether a picked file is a logo
// (an image, told by its first bytes, not by its name or by what the browser says it is), and a
// colour written as #RRGGBB with its role.
import { z } from "zod";

import { failure, success, type Result } from "./result";

/** Which backgrounds a logo is for. A client has at most one of each. */
export const SHADES = ["light", "dark"] as const;
export type Shade = (typeof SHADES)[number];

export const SHADE_LABEL: Record<Shade, string> = { light: "Light", dark: "Dark" };

/** The kinds of image a logo can be, as the logos bucket takes them. */
export type LogoType = "image/png" | "image/jpeg" | "image/webp" | "image/svg+xml";

/** What the file chooser offers. */
export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,.svg";

/** The largest logo the logos bucket takes. */
export const LOGO_BYTES = 5 * 1024 * 1024;

/**
 * How much of a file is read to tell what it is: enough for what an SVG can have before its <svg>
 * tag, such as a licence in a comment or the ENTITY declarations Adobe Illustrator writes.
 */
export const HEAD_BYTES = 64 * 1024;

/** The longest a logo's file name is kept. */
export const LOGO_NAME_LENGTH = 200;

const starts = (head: Uint8Array, bytes: readonly number[], at = 0): boolean =>
  bytes.every((byte, offset) => head[at + offset] === byte);

const ascii = (text: string): number[] => [...text].map((letter) => letter.charCodeAt(0));

/** Just past the first `close` at or after `from`, or -1 when the text ends before one. */
function past(text: string, from: number, close: string): number {
  const at = text.indexOf(close, from);
  return at === -1 ? -1 : at + close.length;
}

/** The first place at or after `from` that isn't XML's whitespace. */
function pastSpace(text: string, from: number): number {
  let at = from;
  while (at < text.length && " \t\r\n".includes(text.charAt(at))) at += 1;
  return at;
}

/**
 * Just past the `>` that closes the doctype opened at `from`, or -1 when the text ends first. A
 * quoted literal, and a comment or processing instruction in its internal subset (`[ ... ]`), can
 * hold a `>` or a `]` that closes nothing.
 */
function pastDoctype(text: string, from: number): number {
  let at = from + "<!DOCTYPE".length;
  let subset = false;
  while (at !== -1 && at < text.length) {
    const char = text.charAt(at);
    if (char === '"' || char === "'") at = past(text, at + 1, char);
    else if (subset && text.startsWith("<!--", at)) at = past(text, at + 4, "-->");
    else if (subset && text.startsWith("<?", at)) at = past(text, at + 2, "?>");
    else if (char === ">" && !subset) return at + 1;
    else {
      if (char === "[") subset = true;
      if (char === "]") subset = false;
      at += 1;
    }
  }
  return -1;
}

/**
 * Whether a text is an SVG: its first tag is <svg>, past the XML prolog before it (an XML
 * declaration, comments, processing instructions and a doctype, with or without an internal
 * subset). Read in one pass, so no file can make it slow. The decoder drops a byte order mark
 * before it.
 */
function isSvg(text: string): boolean {
  let at = 0;
  while (at !== -1) {
    at = pastSpace(text, at);
    if (text.startsWith("<?", at)) at = past(text, at + 2, "?>");
    else if (text.startsWith("<!--", at)) at = past(text, at + 4, "-->");
    else if (text.slice(at, at + 9).toUpperCase() === "<!DOCTYPE") at = pastDoctype(text, at);
    else return /^<svg[ \t\r\n/>]/i.test(text.slice(at, at + 5));
  }
  return false;
}

/** What kind of image a file is, from its first bytes (HEAD_BYTES of them), or null if it's none. */
export function logoType(head: Uint8Array): LogoType | null {
  if (starts(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(head, ascii("RIFF")) && starts(head, ascii("WEBP"), 8)) return "image/webp";
  if (isSvg(new TextDecoder().decode(head))) return "image/svg+xml";
  return null;
}

/**
 * What kind of image a picked file is, from its name, its size and its first bytes, or what the
 * person is told when it can't be a logo.
 */
export function asLogo(name: string, size: number, head: Uint8Array): Result<LogoType> {
  const type = logoType(head);
  if (type === null)
    return failure(`${name} isn't an image. A logo is a PNG, JPEG, WebP or SVG file.`);
  if (size > LOGO_BYTES) return failure(`${name} is larger than 5 MB. A logo is at most 5 MB.`);
  return success(type);
}

/** The first bytes of a file, which tell what kind of file it is. */
export const headOf = async (file: Blob): Promise<Uint8Array> =>
  new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());

/** The name a logo is kept under: the picked file's own, cut to fit. */
export const logoName = (name: string): string => name.trim().slice(0, LOGO_NAME_LENGTH) || "logo";

/** The most colours a client has. */
export const COLOURS_MAX = 12;

/** The longest a colour's role is. */
export const ROLE_LENGTH = 40;

/** A colour as it's typed, in capitals with its #: "0e7490" and "#0E7490" are "#0E7490", "#0e7" is "#00EE77". Null when it isn't one. */
export function hexOf(typed: string): string | null {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(typed.trim())?.[1];
  if (digits === undefined) return null;
  const whole = digits.length === 3 ? [...digits].map((digit) => digit + digit).join("") : digits;
  return `#${whole.toUpperCase()}`;
}

/** A client's colour and its role in the brand: { hex: "#0E7490", role: "Main" }. */
export const COLOUR = z.object({
  hex: z.string().regex(/^#[0-9A-F]{6}$/),
  role: z.string().trim().min(1).max(ROLE_LENGTH),
});

export type Colour = z.infer<typeof COLOUR>;

export const COLOURS = z.array(COLOUR).max(COLOURS_MAX);

/** A logo as the Brand card shows it: the name it was picked with, and a link to its file. */
export type Logo = { name: string; url: string };

/** A client's Brand: its logo for each shade of background, and its colours in their order. */
export type Brand = { logos: Record<Shade, Logo | null>; colours: Colour[] };

/**
 * Where a save puts a logo: a file picked to upload, the logo the client held for light or dark
 * backgrounds (so the two can change places), or none.
 */
export type Placed = Shade | "none" | File;

/** A Brand save as the browser sends it: a form, as files travel in one. */
export function brandForm(save: {
  id: string;
  version: number;
  light: Placed;
  dark: Placed;
  colours: Colour[];
}): FormData {
  const form = new FormData();
  form.set("id", save.id);
  form.set("version", String(save.version));
  form.set("light", save.light);
  form.set("dark", save.dark);
  form.set("colours", JSON.stringify(save.colours));
  return form;
}
