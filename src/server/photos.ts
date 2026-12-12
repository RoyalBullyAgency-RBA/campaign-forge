// The photos' files of people and reference objects, kept in Storage's photos bucket under their
// client's id, and a link signed for each, as a Profile reads them, but for the ones the page
// already holds a link to (src/lib/photo-links.ts). Only teammates reach the bucket
// (supabase/migrations/), and a link is signed as the teammate reading.
import { headOf } from "@/lib/brand";
import { PHOTO_LINK_SECONDS, type PhotoRow, type SentPhoto } from "@/lib/photo-links";
import { asPhoto, photoName } from "@/lib/photos";
import { failure, success, type Result } from "@/lib/result";

import { must, ok, type Db } from "./db";

const BUCKET = "photos";

/**
 * Each group of photos, as a read sends them: a link signed for each photo but those whose files
 * the page says it already holds a link to, which are sent with none, and aren't signed again.
 */
export async function sentPhotos(
  db: Db,
  groups: PhotoRow[][],
  held: readonly string[],
): Promise<SentPhoto[][]> {
  const kept = new Set(held);
  const files = new Set(groups.flat().map((photo) => photo.file));
  const signed = new Map(
    await Promise.all(
      [...files]
        .filter((file) => !kept.has(file))
        .map(async (file) => {
          const link = must(
            await db.storage.from(BUCKET).createSignedUrl(file, PHOTO_LINK_SECONDS),
          );
          return [file, link.signedUrl] as const;
        }),
    ),
  );
  return groups.map((photos) =>
    photos.map((photo) => ({ ...photo, url: signed.get(photo.file) ?? null })),
  );
}

/** Keeps a photo's file under its client, and says where. */
export async function keepPhoto(db: Db, client: string, file: File, type: string): Promise<string> {
  const path = `${client}/${crypto.randomUUID()}`;
  must(await db.storage.from(BUCKET).upload(path, file, { contentType: type }));
  return path;
}

/**
 * Keeps each picked photo under the client, once every one of them is checked, so a refused one
 * keeps nothing. Where each is kept, and its name, in the order picked.
 */
export async function keepPhotos(
  db: Db,
  client: string,
  files: File[],
): Promise<Result<PhotoRow[]>> {
  const checked: { file: File; type: string }[] = [];
  for (const file of files) {
    const photo = asPhoto(file.name, file.size, await headOf(file));
    if (!photo.ok) return failure(photo.error);
    checked.push({ file, type: photo.value });
  }
  const kept: PhotoRow[] = [];
  for (const { file, type } of checked) {
    kept.push({ file: await keepPhoto(db, client, file, type), name: photoName(file.name) });
  }
  return success(kept);
}

/** Removes photos' files that no person or object holds any more. */
export async function removePhotos(db: Db, files: string[]): Promise<void> {
  if (files.length > 0) ok(await db.storage.from(BUCKET).remove(files));
}
