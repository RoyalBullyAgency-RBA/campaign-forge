// Deleting a reel and everything made for it. Every file kept for a reel is listed in reel_files
// before the reels bucket takes it (supabase/migrations/), so the list holds them all: it goes
// with the reel's row, and its files are removed from the bucket.
import type { Json } from "@/database.types";

import { everyRow, maybe, must, ok, type Db } from "./db";

const BUCKET = "reels";

/** How many files one call to the bucket removes. */
const AT_ONCE = 100;

/**
 * Deletes the reel, its steps and its files. Whether there was a reel to delete: none once someone
 * else deleted it first.
 */
export async function deleteReelAndFiles(db: Db, reel: string): Promise<boolean> {
  const files = await everyRow(() =>
    db.from("reel_files").select("file", { count: "exact" }).eq("reel_id", reel).order("file"),
  );
  const gone = maybe(await db.from("reels").delete().eq("id", reel).select("id").maybeSingle());
  if (!gone) return false;
  const kept = files.map((one) => one.file);
  for (let at = 0; at < kept.length; at += AT_ONCE) {
    ok(await db.storage.from(BUCKET).remove(kept.slice(at, at + AT_ONCE)));
  }
  return true;
}

/** How long a link to a reel's file, signed for one read of its page, keeps working. */
const LINK_SECONDS = 24 * 60 * 60;

/** A link signed for each of these files of reels, by file. */
export async function reelLinks(db: Db, files: string[]): Promise<Map<string, string>> {
  const signed = await Promise.all(
    files.map(async (file) => {
      const link = must(await db.storage.from(BUCKET).createSignedUrl(file, LINK_SECONDS));
      return [file, link.signedUrl] as const;
    }),
  );
  return new Map(signed);
}

/**
 * Keeps an image uploaded for this reel, under the reel, listed as its file first so it goes with
 * the reel, and then as one of its uploads, with the name it was picked with. Where it's kept.
 */
export async function keepUpload(
  db: Db,
  reel: string,
  image: { file: File; type: string; name: string },
): Promise<string> {
  const file = `${reel}/${crypto.randomUUID()}`;
  must(await db.from("reel_files").insert({ file, reel_id: reel }).select("file").single());
  must(await db.storage.from(BUCKET).upload(file, image.file, { contentType: image.type }));
  must(
    await db
      .from("reel_uploads")
      .insert({ file, reel_id: reel, name: image.name })
      .select("file")
      .single(),
  );
  return file;
}

/** A picture generated for a reel, as it's kept: what it was made from, and what it cost. */
export type Generation = {
  prompt: NonNullable<Json>;
  model: string;
  references: string[];
  generation: string;
  dollars: number;
};

/**
 * Keeps a picture generated for this reel, under the reel, listed as its file first so it goes
 * with the reel, and then as one of its generated pictures, with what it was made from and what
 * it cost. Where it's kept.
 */
export async function keepGenerated(
  db: Db,
  reel: string,
  image: { bytes: ArrayBuffer; type: string },
  made: Generation,
): Promise<string> {
  const file = `${reel}/${crypto.randomUUID()}`;
  must(await db.from("reel_files").insert({ file, reel_id: reel }).select("file").single());
  must(await db.storage.from(BUCKET).upload(file, image.bytes, { contentType: image.type }));
  must(
    await db
      .from("reel_pictures")
      .insert({
        file,
        reel_id: reel,
        prompt: made.prompt,
        model: made.model,
        reference_photos: made.references,
        generation: made.generation,
        cost_dollars: made.dollars,
      })
      .select("file")
      .single(),
  );
  return file;
}

/**
 * Lettering for a reel's hook, as it's kept: generated, with the words painted in it, the look
 * described, the picture sent with it and what it cost, or uploaded, with the name it was picked
 * with.
 */
export type HookKept =
  | {
      source: "generated";
      words: string;
      look: string;
      picture: NonNullable<Json>;
      generation: string;
      dollars: number;
    }
  | { source: "uploaded"; name: string };

/**
 * Keeps lettering for this reel's hook, under the reel, listed as its file first so it goes with
 * the reel, and then as its hook's lettering, with where it came from. Where it's kept.
 */
export async function keepHook(
  db: Db,
  reel: string,
  image: { bytes: ArrayBuffer | Blob; type: string },
  kept: HookKept,
): Promise<string> {
  const file = `${reel}/${crypto.randomUUID()}`;
  must(await db.from("reel_files").insert({ file, reel_id: reel }).select("file").single());
  must(await db.storage.from(BUCKET).upload(file, image.bytes, { contentType: image.type }));
  must(
    await db
      .from("reel_hooks")
      .insert(
        kept.source === "generated"
          ? {
              file,
              reel_id: reel,
              source: kept.source,
              words: kept.words,
              look: kept.look,
              picture: kept.picture,
              generation: kept.generation,
              cost_dollars: kept.dollars,
            }
          : { file, reel_id: reel, source: kept.source, name: kept.name },
      )
      .select("file")
      .single(),
  );
  return file;
}
