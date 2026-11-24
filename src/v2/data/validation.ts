import type { ClientInput, Issue } from "./types";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
/** For a file input's `accept`. */
export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");
export const MAX_IMAGE_MB = 10;

export const NAME_REQUIRED = "Add a legal or stage company name.";

// A name between dots in an address, such as "example" in example.com.
const LABEL = String.raw`[\p{L}\p{N}]([\p{L}\p{N}-]*[\p{L}\p{N}])?`;
const HOST = String.raw`${LABEL}(\.${LABEL})+`;
const WORD = String.raw`[\p{L}\p{M}\p{N}!#$%&'*+/=?^_\x60{|}~-]+`;
const BEFORE_AT = String.raw`${WORD}(\.${WORD})*`;
const EMAIL_FORM = new RegExp(`^${BEFORE_AT}@${HOST}$`, "u");
const HOST_FORM = new RegExp(`^${HOST}$`, "u");

/** Null when it's empty or fine. The others here work the same way. */
export function emailProblem(value: string): string | null {
  const email = value.trim();
  if (!email || EMAIL_FORM.test(email)) return null;
  return "Enter an email address like name@example.com.";
}

/** The full address for what was typed, or null when it isn't a link. Adds https:// if left out. */
export function fullLink(value: string): string | null {
  const typed = value.trim();
  if (/\s/.test(typed)) return null;
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  try {
    const url = new URL(full);
    const web = url.protocol === "https:" || url.protocol === "http:";
    const host = HOST_FORM.test(url.hostname);
    return web && host && !url.username && !url.password ? full : null;
  } catch {
    return null;
  }
}

export function linkProblem(value: string): string | null {
  return !value.trim() || fullLink(value) ? null : "Enter a link like https://example.com.";
}

export function colorProblem(value: string): string | null {
  return !value.trim() || /^#?[0-9a-f]{6}$/i.test(value.trim())
    ? null
    : "Enter a color like #1A2B3C.";
}

export function imageProblem(file: { name: string; type: string; size: number }): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return `${file.name} isn't a PNG, JPG or WebP image.`;
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    return `${file.name} is larger than ${MAX_IMAGE_MB} MB.`;
  }
  return null;
}

/** What to fix in a new password, from facts about it, so the text itself never gets here. */
export function passwordProblem(typed: {
  hasCurrent: boolean;
  newLength: number;
  repeatMatches: boolean;
}): string | null {
  if (!typed.hasCurrent) return "Enter your current password.";
  if (typed.newLength < 8) return "Use at least 8 characters for the new password.";
  if (!typed.repeatMatches) return "The two new passwords don't match.";
  return null;
}

/** Everything that stops a client from being saved. Empty means it can be. */
export function clientIssues(input: ClientInput): Issue[] {
  const issues: Issue[] = [];
  const add = (field: Issue["field"], message: string | null, index?: number) => {
    if (message) issues.push(index === undefined ? { field, message } : { field, index, message });
  };
  if (!input.legalName.trim() && !input.stageName.trim()) add("legalName", NAME_REQUIRED);
  add("facadeEmail", emailProblem(input.facadeEmail));
  add("website", linkProblem(input.website));
  add("ownEmail", emailProblem(input.ownEmail));
  input.colors.forEach((color, index) => add("colors", colorProblem(color), index));
  return issues;
}

/** The draft without what's never saved: spaces around text, and empty rows. */
export function trimmed(input: ClientInput): ClientInput {
  const list = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);
  return {
    legalName: input.legalName.trim(),
    stageName: input.stageName.trim(),
    facadePhones: input.facadePhones
      .map((row) => ({ id: row.id, platform: row.platform.trim(), phone: row.phone.trim() }))
      .filter((row) => row.platform || row.phone),
    facadeEmail: input.facadeEmail.trim(),
    website: input.website.trim(),
    ownPhone: input.ownPhone.trim(),
    ownEmail: input.ownEmail.trim(),
    services: list(input.services),
    cities: list(input.cities),
    offers: list(input.offers),
    ownerName: input.ownerName.trim(),
    ownerSay: input.ownerSay.trim(),
    ownerPhotos: input.ownerPhotos,
    voice: input.voice.trim(),
    logos: input.logos,
    tagline: input.tagline.trim(),
    colors: list(input.colors),
    referenceImages: input.referenceImages.map((image) => ({ ...image, name: image.name.trim() })),
    reelInstructions: input.reelInstructions.trim(),
  };
}

/** The client as it's saved: trimmed, with links and colors written in full. */
export function cleaned(input: ClientInput): ClientInput {
  const client = trimmed(input);
  return {
    ...client,
    website: fullLink(client.website) ?? "",
    colors: client.colors.map((color) => `#${color.replace("#", "").toUpperCase()}`),
  };
}
