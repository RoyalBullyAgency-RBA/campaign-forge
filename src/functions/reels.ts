// A client's Reels: the list of them, one reel with its five steps as they were saved, starting
// one, saving its words and its cover, uploading an image for its cover, and deleting it. Any teammate does each of them; the database holds who
// may, and refuses a step's save made over a version someone else has already saved over
// (supabase/migrations/).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { now } from "@/lib/clock";
import type { Json } from "@/database.types";
import { asPhoto, PHOTO_ROWS, photoName } from "@/lib/photos";
import {
  COVER,
  isFinished,
  reelTitle,
  samePicture,
  UPLOADED,
  whereItIs,
  WORDS,
  type Cover,
  type PictureRef,
  type SavedSteps,
  type StepKey,
  type Words,
} from "@/lib/reels";
import { headOf } from "@/lib/brand";
import { failure, success, type Result } from "@/lib/result";
import { everyRow, maybe, must, type Db } from "@/server/db";
import { photoLinks } from "@/server/photos";
import { deleteReelAndFiles, keepUpload, reelLinks } from "@/server/reels";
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

/**
 * A picture a cover can use: where it's from, its name, whose it is (a person's or an object's
 * name, or Uploaded for this reel), and a link to it.
 */
export type Picture = { ref: PictureRef; name: string; owner: string; url: string };

/** One reel as its page shows it, from what was saved, and the time it was read at. */
export type ReelPage = {
  readAt: string;
  /** Every picture its cover can use: the client's people's photos, its objects', then its uploads. */
  pictures: Picture[];
  reel: {
    id: string;
    editedAt: string;
    /** Each step as it was last saved. */
    steps: Record<StepKey, StepSave>;
    /** Its words as saved, or null until they are. */
    words: Words | null;
    /** Its cover as saved, or null until it is. */
    cover: Cover | null;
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

/** A saved cover, as the database holds it: the cover, or {} until it's saved. */
const HELD_COVER = z.union([
  COVER,
  z
    .object({})
    .strict()
    .transform(() => null),
]);

const coverIn = (rows: StepRow[]): Cover | null =>
  HELD_COVER.parse(rows.find((row) => row.step === "cover")?.saved ?? {});

/** A picture a cover can use, before its link is signed. */
type Usable = Omit<Picture, "url">;

/**
 * Every picture this client's reel can use for its cover, in the order the picker shows them: each
 * person's photos, as their Profile orders them, then each object's, then this reel's own uploads,
 * the first uploaded first. Another reel's uploads are never among them.
 */
async function usablePictures(db: Db, client: string, reel: string): Promise<Usable[]> {
  const [people, objects, uploads] = await Promise.all([
    everyRow(() =>
      db
        .from("people")
        .select("id, name, photos", { count: "exact" })
        .eq("client_id", client)
        .order("added_at")
        .order("id"),
    ),
    everyRow(() =>
      db
        .from("reference_objects")
        .select("id, name, photos", { count: "exact" })
        .eq("client_id", client)
        .order("added_at")
        .order("id"),
    ),
    everyRow(() =>
      db
        .from("reel_uploads")
        .select("file, name", { count: "exact" })
        .eq("reel_id", reel)
        .order("uploaded_at")
        .order("file"),
    ),
  ]);
  const profile = [...people, ...objects].flatMap((holder) =>
    PHOTO_ROWS.parse(holder.photos).map((photo): Usable => ({
      ref: { from: "profile", file: photo.file },
      name: photo.name,
      owner: holder.name,
    })),
  );
  return [
    ...profile,
    ...uploads.map((upload): Usable => ({
      ref: { from: "upload", file: upload.file },
      name: upload.name,
      owner: UPLOADED,
    })),
  ];
}

/** These pictures, each with a link signed to it. */
async function withLinks(db: Db, pictures: Usable[]): Promise<Picture[]> {
  const files = (from: PictureRef["from"]) =>
    pictures.filter((picture) => picture.ref.from === from).map((picture) => picture.ref.file);
  const [profile, uploads] = await Promise.all([
    photoLinks(db, files("profile")),
    reelLinks(db, files("upload")),
  ]);
  return pictures.map((picture) => ({
    ...picture,
    url: (picture.ref.from === "profile" ? profile : uploads).get(picture.ref.file) ?? "",
  }));
}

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
    const pictures = await withLinks(
      person.db,
      await usablePictures(person.db, data.client, row.id),
    );
    return {
      readAt: now().toISOString(),
      pictures,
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
        cover: coverIn(row.reel_steps),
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

/**
 * Saves one step of a reel over the version that was read, as whoever is signed in. Refused, and
 * nothing of it changed, when someone else saved that step after it was read: who did, and when.
 */
async function saveStep(
  db: Db,
  reel: string,
  step: StepKey,
  version: number,
  saved: NonNullable<Json>,
): Promise<Result<null, SavedFirst>> {
  const done = maybe(
    await db
      .from("reel_steps")
      .update({ saved, version: version + 1 })
      .eq("reel_id", reel)
      .eq("step", step)
      .eq("version", version)
      .select("version")
      .maybeSingle(),
  );
  if (done) return success(null);
  const first = maybe(
    await db
      .from("reel_steps")
      .select("saved_at, saved_by_name")
      .eq("reel_id", reel)
      .eq("step", step)
      .maybeSingle(),
  );
  if (!first?.saved_at) throw new Error("Someone else deleted this reel.");
  return failure({ step, by: first.saved_by_name, at: first.saved_at });
}

export const saveWords = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid(), version: z.number().int(), words: WORDS }))
  .handler(async ({ data }): Promise<Result<null, SavedFirst>> => {
    const person = await someone();
    return saveStep(person.db, data.reel, "words", data.version, data.words);
  });

/** What a cover's save is told when its picture was taken off the Profile since it was picked. */
const PICTURE_GONE = "That picture is no longer on the Profile. Pick another.";

/**
 * Saves the cover: one of the pictures this reel can use, and how it sits in the frame. Refused
 * when a teammate saved the cover first, and when the picture is no longer one it can use.
 */
export const saveCover = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid(), version: z.number().int(), cover: COVER }))
  .handler(async ({ data }): Promise<Result<null, SavedFirst | string>> => {
    const person = await someone();
    const reel = maybe(
      await person.db.from("reels").select("client_id").eq("id", data.reel).maybeSingle(),
    );
    if (!reel) throw new Error("Someone else deleted this reel.");
    const usable = await usablePictures(person.db, reel.client_id, data.reel);
    if (!usable.some((picture) => samePicture(picture.ref, data.cover.picture))) {
      return failure(PICTURE_GONE);
    }
    return saveStep(person.db, data.reel, "cover", data.version, data.cover);
  });

/** An image uploaded for a reel's cover, as uploadPicture() sends it: the reel and the file. */
const UPLOAD_FORM = z
  .instanceof(FormData)
  .transform((form) => ({ reel: form.get("reel"), image: form.get("image") }))
  .pipe(z.object({ reel: z.uuid(), image: z.instanceof(File) }));

/** The form an upload for a reel's cover sends. */
export function uploadForm(reel: string, image: File): FormData {
  const form = new FormData();
  form.set("reel", reel);
  form.set("image", image);
  return form;
}

/**
 * Keeps an image for this reel's cover, as one of this reel's own pictures. The picture, or what
 * the person is told when the file isn't an image a cover can use.
 */
export const uploadPicture = createServerFn({ method: "POST" })
  .validator(UPLOAD_FORM)
  .handler(async ({ data }): Promise<Result<Picture>> => {
    const person = await someone();
    const type = asPhoto(data.image.name, data.image.size, await headOf(data.image));
    if (!type.ok) return type;
    const name = photoName(data.image.name);
    const file = await keepUpload(person.db, data.reel, {
      file: data.image,
      type: type.value,
      name,
    });
    const usable: Usable = { ref: { from: "upload", file }, name, owner: UPLOADED };
    const [picture] = await withLinks(person.db, [usable]);
    if (!picture) throw new Error("The upload has no link.");
    return success(picture);
  });

export const deleteReel = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    if (await deleteReelAndFiles(person.db, data.reel)) return success(null);
    return failure("Someone else deleted this reel first.");
  });
