// A client's Reels: the list of them, one reel with its five steps as they were saved, starting
// one, saving its words and its cover, uploading an image for its cover or generating one,
// generating or uploading the lettering for its hook, and deleting it. Any teammate does each of them; the database holds who may, and refuses a step's
// save made over a version someone else has already saved over (supabase/migrations/).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { now } from "@/lib/clock";
import type { Json } from "@/database.types";
import { letteringPrompt, LOOK_LENGTH, type Hook } from "@/lib/hook-layer";
import { asPhoto, PHOTO_BYTES, PHOTO_ROWS, photoName, photoType } from "@/lib/photos";
import {
  IMAGE_MODEL,
  MOST_PHOTOS,
  modelOf,
  PROMPT,
  promptText,
  type Holder,
  type ImageModel,
  type PromptPart,
} from "@/lib/prompts";
import {
  COVER,
  GENERATED,
  hookLookName,
  generatedName,
  isFinished,
  reelTitle,
  samePicture,
  UPLOADED,
  whereItIs,
  WORDS,
  type Cover,
  type CoverSave,
  type PictureRef,
  type SavedSteps,
  type StepKey,
  type Words,
} from "@/lib/reels";
import { headOf } from "@/lib/brand";
import { failure, success, type Result } from "@/lib/result";
import { everyRow, maybe, must, type Db } from "@/server/db";
import { photoLinks } from "@/server/photos";
import { deleteReelAndFiles, keepGenerated, keepHook, keepUpload, reelLinks } from "@/server/reels";
import { madeLettering, madePicture, referencePhoto } from "@/server/services/leonardo";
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

/** A picture generated for a reel, by its file, and what it was made from. */
export type Made = {
  file: string;
  prompt: PromptPart[];
  model: ImageModel;
  /** The Profile photos sent as references, by file. */
  references: string[];
  /** When it was made. */
  madeAt: string;
};

/**
 * Lettering for a reel's hook: generated, named Look 1 and on in the order made, with the hook's
 * words painted in it and the look described; or uploaded, named as it was picked. And a link to it.
 */
export type HookLettering = {
  file: string;
  source: "generated" | "uploaded";
  name: string;
  /** The words painted in it, when it was generated. */
  words: string | null;
  /** The look described for it, when it was generated. */
  look: string | null;
  url: string;
};

/** One reel as its page shows it, from what was saved, and the time it was read at. */
export type ReelPage = {
  readAt: string;
  /**
   * Every picture its cover can use: the client's people's photos, its objects', its uploads, then
   * the pictures generated for it.
   */
  pictures: Picture[];
  /** The client's people and objects, which a prompt can mention, with their photos. */
  holders: Holder[];
  /** The pictures generated for the reel, the first made first. */
  made: Made[];
  /** The lettering made for the reel's hook, the first made first. */
  hooks: HookLettering[];
  /** Each picture its cover was saved with, once each, as it sat when last saved with it. */
  saves: CoverSave[];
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

/** A held picture and crop, as the database keeps a cover's History. */
const HELD_SAVE = z.object({
  picture: COVER.shape.picture,
  crop: COVER.shape.crop,
  saved_at: z.string(),
});

/** Each picture this reel's cover was saved with, the last saved first. */
async function savesOf(db: Db, reel: string): Promise<CoverSave[]> {
  const rows = await everyRow(() =>
    db
      .from("reel_cover_saves")
      .select("picture, crop, saved_at", { count: "exact" })
      .eq("reel_id", reel)
      .order("saved_at", { ascending: false })
      .order("picture"),
  );
  return rows.map((row) => {
    const held = HELD_SAVE.parse(row);
    return { picture: held.picture, crop: held.crop, savedAt: held.saved_at };
  });
}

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
  const [holders, uploads, made] = await Promise.all([
    holdersOf(db, client),
    everyRow(() =>
      db
        .from("reel_uploads")
        .select("file, name", { count: "exact" })
        .eq("reel_id", reel)
        .order("uploaded_at")
        .order("file"),
    ),
    madeFor(db, reel),
  ]);
  const profile = holders.flatMap((holder) =>
    holder.rows.map((photo): Usable => ({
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
    ...made.map((one, at): Usable => ({
      ref: { from: "generated", file: one.file },
      name: generatedName(at),
      owner: GENERATED,
    })),
  ];
}

/** A person or object on the Profile, with its photos as its row holds them. */
type HolderRows = Holder & { rows: { file: string; name: string }[] };

/** The client's people, then its objects, as their Profile orders them, each with its photos. */
async function holdersOf(db: Db, client: string): Promise<HolderRows[]> {
  const [people, objects] = await Promise.all([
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
  ]);
  const holder =
    (kind: Holder["kind"]) =>
    (row: { id: string; name: string; photos: unknown }): HolderRows => {
      const rows = PHOTO_ROWS.parse(row.photos);
      return { kind, id: row.id, name: row.name, photos: rows.map((one) => one.file), rows };
    };
  return [...people.map(holder("person")), ...objects.map(holder("object"))];
}

/** A generated picture's prompt and photos, as the database holds them. */
const HELD_MADE = z.object({
  file: z.string(),
  prompt: z.array(z.unknown()).transform((parts) => PROMPT.parse(parts)),
  model: IMAGE_MODEL,
  reference_photos: z.array(z.string()),
  made_at: z.string(),
});

/** The pictures generated for this reel, the first made first. */
async function madeFor(db: Db, reel: string): Promise<Made[]> {
  const rows = await everyRow(() =>
    db
      .from("reel_pictures")
      .select("file, prompt, model, reference_photos, made_at", { count: "exact" })
      .eq("reel_id", reel)
      .order("made_at")
      .order("file"),
  );
  return rows.map((row) => {
    const held = HELD_MADE.parse(row);
    return {
      file: held.file,
      prompt: held.prompt,
      model: held.model,
      references: held.reference_photos,
      madeAt: held.made_at,
    };
  });
}

/** A hook's lettering, before its link is signed. */
type HookRow = Omit<HookLettering, "url">;

/** The lettering made for this reel's hook, the first made first, each generated one named Look N. */
async function hooksFor(db: Db, reel: string): Promise<HookRow[]> {
  const rows = await everyRow(() =>
    db
      .from("reel_hooks")
      .select("file, source, name, words, look", { count: "exact" })
      .eq("reel_id", reel)
      .order("made_at")
      .order("file"),
  );
  let looks = 0;
  return rows.map((row): HookRow => {
    const source = z.enum(["generated", "uploaded"]).parse(row.source);
    if (source === "generated") looks += 1;
    return {
      file: row.file,
      source,
      name: source === "generated" ? hookLookName(looks - 1) : (row.name ?? ""),
      words: row.words,
      look: row.look,
    };
  });
}

/** This lettering, each with a link signed to it. */
async function withHookLinks(db: Db, rows: HookRow[]): Promise<HookLettering[]> {
  const links = await reelLinks(
    db,
    rows.map((row) => row.file),
  );
  return rows.map((row) => ({ ...row, url: links.get(row.file) ?? "" }));
}

/** These pictures, each with a link signed to it. */
async function withLinks(db: Db, pictures: Usable[]): Promise<Picture[]> {
  const files = (from: PictureRef["from"]) =>
    pictures.filter((picture) => picture.ref.from === from).map((picture) => picture.ref.file);
  const [profile, reels] = await Promise.all([
    photoLinks(db, files("profile")),
    reelLinks(db, [...files("upload"), ...files("generated")]),
  ]);
  return pictures.map((picture) => ({
    ...picture,
    url: (picture.ref.from === "profile" ? profile : reels).get(picture.ref.file) ?? "",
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
    const [usable, holders, made, hookRows, saves] = await Promise.all([
      usablePictures(person.db, data.client, row.id),
      holdersOf(person.db, data.client),
      madeFor(person.db, row.id),
      hooksFor(person.db, row.id),
      savesOf(person.db, row.id),
    ]);
    const [pictures, hooks] = await Promise.all([
      withLinks(person.db, usable),
      withHookLinks(person.db, hookRows),
    ]);
    return {
      readAt: now().toISOString(),
      pictures,
      holders: holders.map(({ kind, id, name, photos }) => ({ kind, id, name, photos })),
      made,
      hooks,
      saves,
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
  return failure(await savedFirst(db, reel, step));
}

/** Who saved this step of a reel last, and when. */
async function savedFirst(db: Db, reel: string, step: StepKey): Promise<SavedFirst> {
  const first = maybe(
    await db
      .from("reel_steps")
      .select("saved_at, saved_by_name")
      .eq("reel_id", reel)
      .eq("step", step)
      .maybeSingle(),
  );
  if (!first?.saved_at) throw new Error("Someone else deleted this reel.");
  return { step, by: first.saved_by_name, at: first.saved_at };
}

export const saveWords = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid(), version: z.number().int(), words: WORDS }))
  .handler(async ({ data }): Promise<Result<null, SavedFirst>> => {
    const person = await someone();
    return saveStep(person.db, data.reel, "words", data.version, data.words);
  });

/** What a cover's save is told when its picture was taken off the Profile since it was picked. */
const PICTURE_GONE = "That picture is no longer on the Profile. Pick another.";

/** Whether the lettering a hook uses is this reel's own, each of the kind its slot holds. */
function hookIsTheReels(hook: Hook, hooks: HookRow[]): boolean {
  const has = (file: string | null, source: HookRow["source"]) =>
    file === null || hooks.some((one) => one.file === file && one.source === source);
  return has(hook.generated, "generated") && has(hook.uploaded, "uploaded");
}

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
    const [usable, hooks] = await Promise.all([
      usablePictures(person.db, reel.client_id, data.reel),
      hooksFor(person.db, data.reel),
    ]);
    if (!usable.some((picture) => samePicture(picture.ref, data.cover.picture))) {
      return failure(PICTURE_GONE);
    }
    if (!hookIsTheReels(data.cover.hook, hooks)) {
      throw new Error("The hook's lettering isn't this reel's.");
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

/** A picture generated for a reel's cover, and what it was made from. */
export type Generated = { picture: Picture; made: Made };

/**
 * Generates a picture for this reel's cover from a prompt, on the image model picked, with these
 * Profile photos as references, and keeps it as one of the reel's pictures. Each mention in the
 * prompt is a person or object on the reel's client, sent by the name it has now. Refused, and
 * nothing asked of Leonardo, when a teammate saved the cover after it was read, or a photo is no
 * longer on the Profile; Leonardo's own words when it refuses or fails, which costs nothing.
 */
export const generatePicture = createServerFn({ method: "POST" })
  .validator(
    z.object({
      reel: z.uuid(),
      version: z.number().int(),
      model: IMAGE_MODEL,
      prompt: PROMPT,
      references: z.array(z.string().min(1).max(300)).max(MOST_PHOTOS),
    }),
  )
  .handler(async ({ data }): Promise<Result<Generated, SavedFirst | string>> => {
    const person = await someone();
    const reel = maybe(
      await person.db.from("reels").select("client_id").eq("id", data.reel).maybeSingle(),
    );
    if (!reel) throw new Error("Someone else deleted this reel.");
    const step = must(
      await person.db
        .from("reel_steps")
        .select("version")
        .eq("reel_id", data.reel)
        .eq("step", "cover")
        .single(),
    );
    if (step.version !== data.version) {
      return failure(await savedFirst(person.db, data.reel, "cover"));
    }
    const holders = await holdersOf(person.db, reel.client_id);
    // Each mention is sent by the name it has now; one taken off the Profile is no longer one.
    const prompt: PromptPart[] = [];
    for (const part of data.prompt) {
      if (!("mention" in part)) {
        prompt.push(part);
        continue;
      }
      const holder = holders.find(
        (one) => one.id === part.mention.id && one.kind === part.mention.kind,
      );
      if (!holder) return failure(`${part.mention.name} is no longer on the Profile.`);
      prompt.push({ mention: { kind: holder.kind, id: holder.id, name: holder.name } });
    }
    if (data.references.length > modelOf(data.model).photos) {
      return failure(
        `${modelOf(data.model).name} takes ${modelOf(data.model).photos} photos at most.`,
      );
    }
    const onProfile = new Set(holders.flatMap((holder) => holder.photos));
    if (data.references.some((file) => !onProfile.has(file))) return failure(PICTURE_GONE);

    const references: string[] = [];
    for (const file of data.references) {
      const photo = must(await person.db.storage.from("photos").download(file));
      references.push(await referencePhoto({ type: photo.type, bytes: photo }));
    }
    const picture = await madePicture({
      model: data.model,
      prompt: promptText(prompt),
      references,
    });
    if (!picture.ok) return picture;
    const file = await keepGenerated(
      person.db,
      data.reel,
      { bytes: picture.value.bytes, type: picture.value.type },
      {
        prompt,
        model: data.model,
        references: data.references,
        generation: picture.value.generation,
        dollars: picture.value.dollars,
      },
    );
    const made = await madeFor(person.db, data.reel);
    const at = made.findIndex((one) => one.file === file);
    const mine = made[at];
    if (!mine) throw new Error("The picture just kept isn't among the reel's.");
    const usable: Usable = {
      ref: { from: "generated", file },
      name: generatedName(at),
      owner: GENERATED,
    };
    const [linked] = await withLinks(person.db, [usable]);
    if (!linked) throw new Error("The picture has no link.");
    return success({ picture: linked, made: mine });
  });

/** Why lettering for the hook is refused before Leonardo is asked: there's no picture to fit. */
const NO_PICTURE = "Pick or make the picture first: the hook is made to fit it.";

/** A picture's bytes and type, from the bucket it's kept in. */
async function pictureBytes(db: Db, picture: PictureRef): Promise<Blob> {
  const bucket = picture.from === "profile" ? "photos" : "reels";
  return must(await db.storage.from(bucket).download(picture.file));
}

/**
 * Generates lettering for this reel's hook: its saved words, in the look described, on GPT Image 2.6
 * with transparency on, with the cover's picture sent so its colours fit. Kept as the reel's hook
 * lettering, named Look N. Refused, and nothing asked of Leonardo, when a teammate saved the cover
 * after it was read, or the picture is no longer one the cover can use; Leonardo's own words when
 * it refuses or fails, which costs nothing.
 */
export const generateHook = createServerFn({ method: "POST" })
  .validator(
    z.object({
      reel: z.uuid(),
      version: z.number().int(),
      picture: COVER.shape.picture,
      look: z.string().max(LOOK_LENGTH),
    }),
  )
  .handler(async ({ data }): Promise<Result<HookLettering, SavedFirst | string>> => {
    const person = await someone();
    const reel = maybe(
      await person.db.from("reels").select("client_id").eq("id", data.reel).maybeSingle(),
    );
    if (!reel) throw new Error("Someone else deleted this reel.");
    const steps = await everyRow(() =>
      person.db
        .from("reel_steps")
        .select(STEP_COLUMNS, { count: "exact" })
        .eq("reel_id", data.reel)
        .order("step"),
    );
    if (byStep(steps).cover.version !== data.version) {
      return failure(await savedFirst(person.db, data.reel, "cover"));
    }
    const words = wordsIn(steps);
    if (!words) throw new Error("The hook's words aren't saved yet.");
    const usable = await usablePictures(person.db, reel.client_id, data.reel);
    if (!usable.some((picture) => samePicture(picture.ref, data.picture))) {
      return failure(NO_PICTURE);
    }
    const picture = await pictureBytes(person.db, data.picture);
    const sent = await referencePhoto({ type: picture.type, bytes: picture });
    const look = data.look.trim();
    const made = await madeLettering({ prompt: letteringPrompt(words.hook, look), picture: sent });
    if (!made.ok) return made;
    const file = await keepHook(
      person.db,
      data.reel,
      { bytes: made.value.bytes, type: made.value.type },
      {
        source: "generated",
        words: words.hook.trim(),
        look,
        picture: data.picture,
        generation: made.value.generation,
        dollars: made.value.dollars,
      },
    );
    return success(await hookKept(person.db, data.reel, file));
  });

/** Lettering just kept for this reel's hook, named as the reel's lettering names it, with its link. */
async function hookKept(db: Db, reel: string, file: string): Promise<HookLettering> {
  const mine = (await hooksFor(db, reel)).find((one) => one.file === file);
  if (!mine) throw new Error("The lettering just kept isn't among the reel's.");
  const [linked] = await withHookLinks(db, [mine]);
  if (!linked) throw new Error("The lettering has no link.");
  return linked;
}

/**
 * What kind of see-through image a picked file is, from its name, its size and its first bytes: a
 * PNG or a WebP. Or what the person is told when it can't be a hook's lettering.
 */
function asSeeThrough(name: string, size: number, head: Uint8Array): Result<string> {
  const type = photoType(head);
  if (type !== "image/png" && type !== "image/webp") {
    return failure(`${name} can't be see-through. A hook image is a PNG or WebP.`);
  }
  if (size > PHOTO_BYTES)
    return failure(`${name} is larger than 10 MB. A hook image is at most 10 MB.`);
  return success(type);
}

/**
 * Keeps a see-through image as lettering for this reel's hook. The lettering, or what the person
 * is told when the file can't be one.
 */
export const uploadHook = createServerFn({ method: "POST" })
  .validator(UPLOAD_FORM)
  .handler(async ({ data }): Promise<Result<HookLettering>> => {
    const person = await someone();
    const type = asSeeThrough(data.image.name, data.image.size, await headOf(data.image));
    if (!type.ok) return type;
    const file = await keepHook(
      person.db,
      data.reel,
      { bytes: data.image, type: type.value },
      { source: "uploaded", name: photoName(data.image.name) },
    );
    return success(await hookKept(person.db, data.reel, file));
  });

export const deleteReel = createServerFn({ method: "POST" })
  .validator(z.object({ reel: z.uuid() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    if (await deleteReelAndFiles(person.db, data.reel)) return success(null);
    return failure("Someone else deleted this reel first.");
  });
