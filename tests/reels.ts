// Reels a test makes for itself, as a teammate would have started them and saved their steps.
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/database.types";
import { STEPS, type Words } from "@/lib/reels";

import { local } from "./support/database";
import type { Account } from "./team";

/** A client that skips row level security, for setting a test's world up. Never the app's. */
function admin() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

/** How a reel was left: when it was started, and its words if they were saved, and when. */
export type Started = { at: Date; words?: { words: Words; savedAt: Date } };

/**
 * A reel of this client, started by this teammate with its five steps, as start_reel() does, and
 * its words saved by them if it has them. Its id.
 */
export async function newReel(by: Account, client: string, started: Started): Promise<string> {
  const db = admin();
  const at = started.at.toISOString();
  const reel = await db
    .from("reels")
    .insert({ client_id: client, added_at: at, edited_at: at, edited_by: by.id })
    .select("id")
    .single();
  if (reel.error) throw new Error(reel.error.message);
  const words = started.words;
  const steps = await db.from("reel_steps").insert(
    STEPS.map((step) =>
      step === "words" && words
        ? {
            reel_id: reel.data.id,
            step,
            saved: words.words,
            version: 2,
            saved_at: words.savedAt.toISOString(),
            saved_by: by.id,
          }
        : { reel_id: reel.data.id, step, saved: {}, version: 1, saved_at: null, saved_by: null },
    ),
  );
  if (steps.error) throw new Error(steps.error.message);
  return reel.data.id;
}

/**
 * A reel's words saved by this teammate at this time, over whichever version is there, as their
 * own save from another browser would have been: one version on, with their name and time.
 */
export async function wordsSavedBy(
  by: Account,
  reel: string,
  words: Words,
  at: Date,
): Promise<void> {
  const db = admin();
  const read = await db
    .from("reel_steps")
    .select("version")
    .eq("reel_id", reel)
    .eq("step", "words")
    .single();
  if (read.error) throw new Error(read.error.message);
  const saved = await db
    .from("reel_steps")
    .update({
      saved: words,
      version: read.data.version + 1,
      saved_at: at.toISOString(),
      saved_by: by.id,
    })
    .eq("reel_id", reel)
    .eq("step", "words")
    .eq("version", read.data.version)
    .select("version")
    .single();
  if (saved.error) throw new Error(saved.error.message);
}
