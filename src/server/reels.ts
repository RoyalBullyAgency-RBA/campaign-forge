// Deleting a reel and everything made for it. Every file kept for a reel is listed in reel_files
// before the reels bucket takes it (supabase/migrations/), so the list holds them all: it goes
// with the reel's row, and its files are removed from the bucket.
import { everyRow, maybe, ok, type Db } from "./db";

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
