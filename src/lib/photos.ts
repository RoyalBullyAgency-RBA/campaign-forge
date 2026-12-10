// The photos of a person or a reference object, as the browser and the server both check them:
// whether a picked file is a photo (a PNG, JPEG or WebP, told by its first bytes, not by its name
// or by what the browser says it is), how large one can be, and how many each has. And how a row
// holds them, and how a save says which it keeps.
import { z } from "zod";

import { logoType } from "./brand";
import { failure, success, type Result } from "./result";

export type PhotoType = "image/png" | "image/jpeg" | "image/webp";

/** What the file chooser offers. */
export const PHOTO_ACCEPT = "image/png,image/jpeg,image/webp";

/** The largest photo the photos bucket takes. */
export const PHOTO_BYTES = 10 * 1024 * 1024;

/**
 * The most photos a person or an object has: as many as a video model takes to show what they
 * look like.
 */
export const PHOTOS_MAX = 10;

/** The longest a photo's file name is kept. */
export const PHOTO_NAME_LENGTH = 200;

/** What kind of photo a file is, from its first bytes, or null if it's none. */
export function photoType(head: Uint8Array): PhotoType | null {
  const type = logoType(head);
  return type === "image/png" || type === "image/jpeg" || type === "image/webp" ? type : null;
}

/**
 * What kind of photo a picked file is, from its name, its size and its first bytes, or what the
 * person is told when it can't be a photo.
 */
export function asPhoto(name: string, size: number, head: Uint8Array): Result<PhotoType> {
  const type = photoType(head);
  if (type === null) return failure(`${name} isn't a photo. A photo is a PNG, JPEG or WebP file.`);
  if (size > PHOTO_BYTES) return failure(`${name} is larger than 10 MB. A photo is at most 10 MB.`);
  return success(type);
}

/** The name a photo is kept under: the picked file's own, cut to fit. */
export const photoName = (name: string): string =>
  name.trim().slice(0, PHOTO_NAME_LENGTH) || "photo";

/**
 * What a person is told when a save would give someone or something more photos than it can have:
 * "A person", "An object".
 */
export const tooManyPhotos = (holder: string): string =>
  `${holder} has at most ${PHOTOS_MAX} photos. Remove one to add another.`;

/** Photos as a row holds them, in order: where each file is kept, and the name it was picked with. */
export const PHOTO_ROWS = z.array(z.object({ file: z.string(), name: z.string() }));

/** The photos a save keeps, by where each is kept, in order, as a form sends them: JSON. */
export const KEPT_PHOTOS = z
  .string()
  .transform((text, context): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      context.addIssue({ code: "custom", message: "The photos kept aren't JSON." });
      return z.NEVER;
    }
  })
  .pipe(z.array(z.string()).max(PHOTOS_MAX));
