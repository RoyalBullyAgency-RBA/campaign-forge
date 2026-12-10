// The photos' files of people and reference objects, kept in Storage's photos bucket under their
// client's id, and a link signed for each, as a Profile reads them. Only teammates reach the bucket
// (supabase/migrations/).
import { headOf } from "@/lib/brand";
import { asPhoto, photoName } from "@/lib/photos";
import { failure, success, type Result } from "@/lib/result";

import { must, ok, type Db } from "./db";

const BUCKET = "photos";

/** How long a link to a photo, signed for one read of a Profile, keeps working. */
const LINK_SECONDS = 24 * 60 * 60;

/** A photo as a row holds it: where its file is kept, and the name it was picked with. */
export type PhotoRow = { file: string; name: string };

/** A link signed for each of these photos' files, by file. */
export async function photoLinks(db: Db, files: string[]): Promise<Map<string, string>> {
  const signed = await Promise.all(
    files.map(async (file) => {
      const link = must(await db.storage.from(BUCKET).createSignedUrl(file, LINK_SECONDS));
      return [file, link.signedUrl] as const;
    }),
  );
  return new Map(signed);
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
