// A client's Reels: the list of them, one reel with its five steps as they were saved, starting
// one, saving its words and deleting it. Any teammate does each of them; the database holds who
// may, and refuses a step's save made over a version someone else has already saved over
// (supabase/migrations/).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { now } from "@/lib/clock";
import {
  isFinished,
  reelTitle,
  whereItIs,
  WORDS,
  type SavedSteps,
  type StepKey,
  type Words,
} from "@/lib/reels";
import { failure, success, type Result } from "@/lib/result";
import { everyRow, maybe, must } from "@/server/db";
import { deleteReelAndFiles } from "@/server/reels";
import { someone } from "@/server/session";

/**
 * A reel as the reels list shows it: what names it, where it is, whether that's Finished, and
 * when it was last edited.
 */
export type ReelSummary = {
  id: string;
  title: string;
  where: string;
  finished: boolean;
  editedAt: string;
};

/** A client's reels, the last edited first, and the time they were read at. */
export type ReelList = { readAt: string; reels: ReelSummary[] };

/** A step as it was last saved: its version, and who saved it and when, or null if never. */
export type StepSave = { version: number; savedAt: string | null; savedBy: string | null };

/** One reel as its page shows it, from what was saved, and the time it was read at. */
export type ReelPage = {
  readAt: string;
  reel: {
    id: string;
    editedAt: string;
    /** Each step as it was last saved. */
    steps: Record<StepKey, StepSave>;
    /** Its words as saved, or null until they are. */
    words: Words | null;
  };
};

/** A step's row, as a reel is read with its steps. */
type StepRow = {
  step: StepKey;
  saved: unknown;
  version: number;
  saved_at: string | null;
  saved_by_name: string | null;
};

/** Saved words, as the database holds them: the words, or {} until they're saved. */
const HELD_WORDS = z.union([
  z.object({ title: z.string(), hook: z.string(), caption: z.string() }).strict(),
  z
    .object({})
    .strict()
    .transform(() => null),
]);

const wordsIn = (rows: StepRow[]): Words | null => {
  return HELD_WORDS.parse(rows.find((row) => row.step === "words")?.saved ?? {});
};

/** Each step's row, by step. A reel has all five from the start. */
function byStep(rows: StepRow[]): Record<StepKey, StepRow> {
  const found = (step: StepKey) => {
    const row = rows.find((one) => one.step === step);
    if (!row) throw new Error(`This reel has no ${step} step.`);
    return row;
  };
  return {
    words: found("words"),
    cover: found("cover"),
    video: found("video"),
    overlay: found("overlay"),
    finish: found("finish"),
  };
}

const savedSteps = (rows: StepRow[]): SavedSteps => {
  const steps = byStep(rows);
  return {
    words: steps.words.saved_at !== null,
    cover: steps.cover.saved_at !== null,
    video: steps.video.saved_at !== null,
    overlay: steps.overlay.saved_at !== null,
    finish: steps.finish.saved_at !== null,
  };
};

const STEP_COLUMNS = "step, saved, version, saved_at, saved_by_name";

export const reelList = createServerFn({ method: "GET" })
  .validator(z.object({ client: z.uuid() }))
  .handler(async ({ data }): Promise<ReelList> => {
    const person = await someone();
    const rows = await everyRow(() =>
      person.db
        .from("reels")
        .select(`id, edited_at, reel_steps (${STEP_COLUMNS})`, { count: "exact" })
        .eq("client_id", data.client)
        .order("edited_at", { ascending: false })
        .order("id"),
    );
    return {
      readAt: now().toISOString(),
      reels: rows.map((row) => ({
        id: row.id,
        title: reelTitle(wordsIn(row.reel_steps)),
        where: whereItIs(savedSteps(row.reel_steps)),
        finished: isFinished(savedSteps(row.reel_steps)),
        editedAt: row.edited_at,
      })),
    };
  });

/** Reads one reel of this client with its steps, or null when the client has no such reel. */
export const reelPage = createServerFn({ method: "GET" })
  .validator(z.object({ client: z.uuid(), reel: z.string() }))
  .handler(async ({ data }): Promise<ReelPage | null> => {
    // Any text: an address with no such reel is told it doesn't exist, as a mistyped one is.
    if (!z.uuid().safeParse(data.reel).success) return null;
    const person = await someone();
    const row = maybe(
      await person.db
        .from("reels")
        .select(`id, edited_at, reel_steps (${STEP_COLUMNS})`)
        .eq("id", data.reel)
        .eq("client_id", data.client)
        .maybeSingle(),
    );
    if (!row) return null;
    const steps = byStep(row.reel_steps);
    const save = (step: StepKey): StepSave => ({
      version: steps[step].version,
      savedAt: steps[step].saved_at,
      savedBy: steps[step].saved_by_name,
    });
    return {
      readAt: now().toISOString(),
      reel: {
        id: row.id,
        editedAt: row.edited_at,
        steps: {
          words: save("words"),
          cover: save("cover"),
          video: save("video"),
          overlay: save("overlay"),
          finish: save("finish"),
        },
        words: wordsIn(row.reel_steps),
      },
    };
  });

/** Starts a reel for this client, with its five steps and none of them saved. Its id. */
export const startReel = createServerFn({ method: "POST" })
  .validator(z.object({ client: z.uuid() }))
  .handler(async ({ data }): Promise<string> => {
    const person = await someone();
    return must(await person.db.rpc("start_reel", { client: data.client }));
  });

/**
 * Why a step's save was refused: someone else saved it after it was read. Who did, or null once
 * they've left the team, and when, so the page can say it in the reader's own time zone.
 */
export type SavedFirst = { step: StepKey; by: string | null; at: string };

export const saveWords = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid(), version: z.number().int(), words: WORDS }))
  .handler(async ({ data }): Promise<Result<null, SavedFirst>> => {
    const person = await someone();
    const saved = maybe(
      await person.db
        .from("reel_steps")
        .update({ saved: data.words, version: data.version + 1 })
        .eq("reel_id", data.reel)
        .eq("step", "words")
        .eq("version", data.version)
        .select("version")
        .maybeSingle(),
    );
    if (saved) return success(null);
    const first = maybe(
      await person.db
        .from("reel_steps")
        .select("saved_at, saved_by_name")
        .eq("reel_id", data.reel)
        .eq("step", "words")
        .maybeSingle(),
    );
    if (!first?.saved_at) throw new Error("Someone else deleted this reel.");
    return failure({ step: "words", by: first.saved_by_name, at: first.saved_at });
  });

export const deleteReel = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    if (await deleteReelAndFiles(person.db, data.reel)) return success(null);
    return failure("Someone else deleted this reel first.");
  });
