// Reels a test makes for itself, as a teammate would have started them and saved their steps.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

import type { Database } from "@/database.types";
import type { Hook } from "@/lib/hook-layer";
import { STEPS, type Cover, type Words } from "@/lib/reels";

import type { Photo } from "./people";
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

/**
 * An image a teammate uploaded for this reel at this time, kept in the reels bucket under the reel
 * and listed as its file and as one of its uploads, as the Cover step's Upload keeps one. Where
 * it's kept.
 */
export async function uploadedFor(reel: string, image: Photo, at: Date): Promise<string> {
  const db = admin();
  const file = `${reel}/${randomUUID()}`;
  const listed = await db
    .from("reel_files")
    .insert({ file, reel_id: reel, kept_at: at.toISOString() });
  if (listed.error) throw new Error(listed.error.message);
  const kept = await db.storage
    .from("reels")
    .upload(file, image.buffer, { contentType: image.mimeType });
  if (kept.error) throw new Error(kept.error.message);
  const upload = await db
    .from("reel_uploads")
    .insert({ file, reel_id: reel, name: image.name, uploaded_at: at.toISOString() });
  if (upload.error) throw new Error(upload.error.message);
  return file;
}

/**
 * Lettering generated for this reel's hook at this time, from these words in this look, kept in the
 * reels bucket under the reel and listed as its file and as its hook's lettering, as the Cover
 * step's Generate keeps it. Where it's kept.
 */
export async function letteredFor(
  reel: string,
  image: Photo,
  made: { words: string; look: string; picture: Cover["picture"]; at: Date },
): Promise<string> {
  const db = admin();
  const file = `${reel}/${randomUUID()}`;
  const listed = await db
    .from("reel_files")
    .insert({ file, reel_id: reel, kept_at: made.at.toISOString() });
  if (listed.error) throw new Error(listed.error.message);
  const kept = await db.storage
    .from("reels")
    .upload(file, image.buffer, { contentType: image.mimeType });
  if (kept.error) throw new Error(kept.error.message);
  const lettering = await db.from("reel_hooks").insert({
    file,
    reel_id: reel,
    source: "generated",
    words: made.words,
    look: made.look,
    picture: made.picture,
    generation: "2b6c1f0e-5d3a-4c7e-9f21-8a4d6e0b7c13",
    cost_dollars: 0.053,
    made_at: made.at.toISOString(),
  });
  if (lettering.error) throw new Error(lettering.error.message);
  return file;
}

/**
 * A reel's cover saved by this teammate at this time, over whichever version is there, as their
 * own save from another browser would have been: one version on, with their name and time.
 */
export async function coverSavedBy(
  by: Account,
  reel: string,
  cover: { picture: NonNullable<Cover["picture"]>; crop: Cover["crop"]; hook: Hook },
  at: Date,
): Promise<void> {
  const db = admin();
  const read = await db
    .from("reel_steps")
    .select("version")
    .eq("reel_id", reel)
    .eq("step", "cover")
    .single();
  if (read.error) throw new Error(read.error.message);
  const saved = await db
    .from("reel_steps")
    .update({
      saved: cover,
      version: read.data.version + 1,
      saved_at: at.toISOString(),
      saved_by: by.id,
    })
    .eq("reel_id", reel)
    .eq("step", "cover")
    .eq("version", read.data.version)
    .select("version")
    .single();
  if (saved.error) throw new Error(saved.error.message);
}

/**
 * What Leonardo charged for each picture generated for this reel, the first made first, as the
 * database keeps it out of the app's sight.
 */
export async function generatedCosts(reel: string): Promise<number[]> {
  const db = admin();
  const read = await db
    .from("reel_pictures")
    .select("cost_dollars")
    .eq("reel_id", reel)
    .order("made_at");
  if (read.error) throw new Error(read.error.message);
  return read.data.map((row) => row.cost_dollars);
}

/**
 * A picture generated for this reel at this time from a prompt that mentions no one, kept in the
 * reels bucket under the reel and listed as its file and as one of its pictures, as the Cover
 * step's Generate keeps one. Where it's kept.
 */
export async function generatedFor(reel: string, image: Photo, at: Date): Promise<string> {
  const db = admin();
  const file = `${reel}/${randomUUID()}`;
  const listed = await db
    .from("reel_files")
    .insert({ file, reel_id: reel, kept_at: at.toISOString() });
  if (listed.error) throw new Error(listed.error.message);
  const kept = await db.storage
    .from("reels")
    .upload(file, image.buffer, { contentType: image.mimeType });
  if (kept.error) throw new Error(kept.error.message);
  const picture = await db.from("reel_pictures").insert({
    file,
    reel_id: reel,
    prompt: [{ text: "A white pickup truck parked by a roof, late afternoon light." }],
    model: "nano-banana-pro",
    reference_photos: [],
    generation: "1f1ef3f8-407a-6e30-8acb-5a948176c38a",
    cost_dollars: 0.2093,
    made_at: at.toISOString(),
  });
  if (picture.error) throw new Error(picture.error.message);
  return file;
}
