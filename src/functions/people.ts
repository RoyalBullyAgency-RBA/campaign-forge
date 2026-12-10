// A client's People: everyone who speaks in its content, a mascot included, each with photos, a
// voice from the agency's ElevenLabs account, and how their name is said. Any teammate reads them,
// adds one, changes one (all of it in the editor, or only the voice from their card) over the
// version they read, removes one, and hears a name read aloud in a voice with the client's model. The database holds who may (supabase/migrations/); ElevenLabs is reached through
// its door, src/server/services/elevenlabs.ts.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { nameLine, PERSON_NAME_LENGTH, SAY_AS_LENGTH, TITLE_LENGTH } from "@/lib/client-people";
import { headOf } from "@/lib/brand";
import { asPhoto, photoName, PHOTOS_MAX, TOO_MANY_PHOTOS } from "@/lib/photos";
import { failure, success, type Result } from "@/lib/result";
import type { Voice, VoiceKind } from "@/lib/voices";
import { everyRow, maybe, must, type Db } from "@/server/db";
import { keepPhoto, photoLinks, removePhotos, type PhotoRow } from "@/server/photos";
import { accountVoices, speech, VOICE_ID, voiceOf } from "@/server/services/elevenlabs";
import { someone, type Person as SignedIn } from "@/server/session";

/** A person's photo: where it's kept, the name it was picked with, and a link to it. */
export type PersonPhoto = PhotoRow & { url: string };

/** A person as their card shows them. */
export type Person = {
  id: string;
  name: string;
  title: string | null;
  /** Their voice: ElevenLabs' id for it, and its name and kind as they were when it was picked. */
  voice: { id: string; name: string; kind: VoiceKind };
  /** Their name typed the way it sounds, which the voice reads in its place, or null to read it as written. */
  sayAs: string | null;
  photos: PersonPhoto[];
  version: number;
};

const PHOTO_ROWS = z.array(z.object({ file: z.string(), name: z.string() }));

const COLUMNS = "id, name, title, voice_id, voice_name, voice_kind, say_as, photos, version";

/** What a save made over a version someone else has already saved over is told. */
const SAVED_FIRST = "Someone else saved this person first. Reload the page to see their changes.";

/** What a person is told when ElevenLabs no longer has the voice they picked. */
const NO_SUCH_VOICE = "ElevenLabs no longer has this voice. Choose another.";

/** What the person is told when ElevenLabs couldn't be asked. */
const unreachable = (error: unknown) =>
  `ElevenLabs couldn't be reached. ${error instanceof Error ? error.message : String(error)}`;

/** Someone signed in and on the team: only a teammate asks ElevenLabs anything. */
async function teammate(): Promise<SignedIn> {
  const person = await someone();
  if (maybe(await person.db.rpc("my_role")) === null) {
    throw new Error("This account isn't on the team.");
  }
  return person;
}

/** A voice in the agency's account by its id, or what the person is told when it can't be had. */
async function pickedVoice(id: string): Promise<Result<Voice>> {
  try {
    const voice = await voiceOf(id);
    return voice ? success(voice) : failure(NO_SUCH_VOICE);
  } catch (error) {
    return failure(unreachable(error));
  }
}

/** The voice's columns, as a person's row holds them. */
const voiceColumns = (voice: Voice) => ({
  voice_id: voice.id,
  voice_name: voice.name,
  voice_kind: voice.kind,
});

/**
 * Keeps each picked photo under the client, once every one of them is checked, so a refused one
 * keeps nothing. Where each is kept, and its name, in the order picked.
 */
async function keepPhotos(db: Db, client: string, files: File[]): Promise<Result<PhotoRow[]>> {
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

export const clientPeople = createServerFn({ method: "GET" })
  .validator(z.object({ client: z.string() }))
  .handler(async ({ data }): Promise<Person[]> => {
    if (!z.uuid().safeParse(data.client).success) return [];
    const person = await someone();
    const rows = await everyRow(() =>
      person.db
        .from("people")
        .select(COLUMNS, { count: "exact" })
        .eq("client_id", data.client)
        .order("added_at")
        .order("id"),
    );
    const held = rows.map((row) => ({ row, photos: PHOTO_ROWS.parse(row.photos) }));
    const links = await photoLinks(
      person.db,
      held.flatMap(({ photos }) => photos.map((photo) => photo.file)),
    );
    return held.map(({ row, photos }) => ({
      id: row.id,
      name: row.name,
      title: row.title,
      voice: { id: row.voice_id, name: row.voice_name, kind: row.voice_kind },
      sayAs: row.say_as,
      photos: photos.map((photo) => ({ ...photo, url: links.get(photo.file) ?? "" })),
      version: row.version,
    }));
  });

/** Every voice in the agency's ElevenLabs account, to pick one from. */
export const voiceLibrary = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<Voice[]>> => {
    await teammate();
    try {
      return success(await accountVoices());
    } catch (error) {
      return failure(unreachable(error));
    }
  },
);

/** Where ElevenLabs keeps its own recording of a voice, or null when it has none. */
export const voicePreview = createServerFn({ method: "GET" })
  .validator(z.object({ voice: VOICE_ID }))
  .handler(async ({ data }): Promise<Result<string | null>> => {
    await teammate();
    const voice = await pickedVoice(data.voice);
    return voice.ok ? success(voice.value.preview) : voice;
  });

/** A name read aloud: the line that was read, and the recording, as an address the browser plays. */
export type Heard = { line: string; audio: string };

/**
 * A person's name read aloud in this voice, with the client's voice model: as it's typed to sound
 * when it is, or as written. What's heard is the name as the card holds it now, saved or not.
 */
export const hearName = createServerFn({ method: "POST" })
  .validator(
    z.object({
      client: z.uuid(),
      voice: VOICE_ID,
      name: z.string().trim().min(1).max(PERSON_NAME_LENGTH),
      sayAs: z.string().trim().max(SAY_AS_LENGTH),
    }),
  )
  .handler(async ({ data }): Promise<Result<Heard>> => {
    const person = await teammate();
    const client = must(
      await person.db.from("clients").select("voice_model").eq("id", data.client).single(),
    );
    const line = nameLine(data.name, data.sayAs);
    try {
      const recording = await speech(data.voice, client.voice_model, line);
      if (recording === null) return failure(NO_SUCH_VOICE);
      const audio = `data:${recording.type};base64,${Buffer.from(recording.bytes).toString("base64")}`;
      return success({ line, audio });
    } catch (error) {
      return failure(unreachable(error));
    }
  });

/** A person's save, as personForm() in src/lib/client-people.ts sends it. */
const PERSON_FORM = z.instanceof(FormData).transform((form) => ({
  ...Object.fromEntries([...form.entries()].filter(([name]) => name !== "photo")),
  photos: form.getAll("photo"),
}));

const KEPT = z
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

const PERSON = {
  name: z.string().trim().min(1).max(PERSON_NAME_LENGTH),
  title: z.string().trim().max(TITLE_LENGTH),
  voice: VOICE_ID,
  sayAs: z.string().trim().max(SAY_AS_LENGTH),
  kept: KEPT,
  photos: z.array(z.instanceof(File)),
};

export const addPerson = createServerFn({ method: "POST" })
  .validator(PERSON_FORM.pipe(z.object({ client: z.uuid(), ...PERSON })))
  .handler(async ({ data }): Promise<Result<string>> => {
    const person = await someone();
    if (data.photos.length > PHOTOS_MAX) return failure(TOO_MANY_PHOTOS);
    const voice = await pickedVoice(data.voice);
    if (!voice.ok) return voice;
    const photos = await keepPhotos(person.db, data.client, data.photos);
    if (!photos.ok) return photos;
    try {
      const added = must(
        await person.db
          .from("people")
          .insert({
            client_id: data.client,
            name: data.name,
            title: data.title || null,
            ...voiceColumns(voice.value),
            say_as: data.sayAs || null,
            photos: photos.value,
          })
          .select("id")
          .single(),
      );
      return success(added.id);
    } catch (error) {
      // A person who wasn't added keeps no photos.
      await removePhotos(
        person.db,
        photos.value.map((photo) => photo.file),
      );
      throw error;
    }
  });

export const savePerson = createServerFn({ method: "POST" })
  .validator(
    PERSON_FORM.pipe(
      z.object({
        id: z.uuid(),
        version: z
          .string()
          .transform((text) => Number(text))
          .pipe(z.number().int()),
        ...PERSON,
      }),
    ),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const held = maybe(
      await person.db
        .from("people")
        .select("client_id, voice_id, photos")
        .eq("id", data.id)
        .eq("version", data.version)
        .maybeSingle(),
    );
    if (!held) return failure(SAVED_FIRST);
    const had = PHOTO_ROWS.parse(held.photos);
    const kept = data.kept.flatMap((file) => had.filter((photo) => photo.file === file));
    if (kept.length !== data.kept.length) return failure(SAVED_FIRST);
    if (kept.length + data.photos.length > PHOTOS_MAX) return failure(TOO_MANY_PHOTOS);

    let voice: Voice | null = null;
    if (data.voice !== held.voice_id) {
      const picked = await pickedVoice(data.voice);
      if (!picked.ok) return picked;
      voice = picked.value;
    }
    const added = await keepPhotos(person.db, held.client_id, data.photos);
    if (!added.ok) return added;
    const saved = maybe(
      await person.db
        .from("people")
        .update({
          name: data.name,
          title: data.title || null,
          ...(voice && voiceColumns(voice)),
          say_as: data.sayAs || null,
          photos: [...kept, ...added.value],
          version: data.version + 1,
        })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) {
      await removePhotos(
        person.db,
        added.value.map((photo) => photo.file),
      );
      return failure(SAVED_FIRST);
    }
    // The photos the save let go of go with it.
    await removePhotos(
      person.db,
      had.filter((photo) => !data.kept.includes(photo.file)).map((photo) => photo.file),
    );
    return success(null);
  });

/** Changes only a person's voice, from their card. The voice it changed to. */
export const changeVoice = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid(), version: z.number().int(), voice: VOICE_ID }))
  .handler(async ({ data }): Promise<Result<Voice>> => {
    const person = await someone();
    const voice = await pickedVoice(data.voice);
    if (!voice.ok) return voice;
    const saved = maybe(
      await person.db
        .from("people")
        .update({ ...voiceColumns(voice.value), version: data.version + 1 })
        .eq("id", data.id)
        .eq("version", data.version)
        .select("id")
        .maybeSingle(),
    );
    if (!saved) return failure(SAVED_FIRST);
    return voice;
  });

/** Removes a person and their photos from their client. Their voice stays in ElevenLabs. */
export const removePerson = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const gone = maybe(
      await person.db.from("people").delete().eq("id", data.id).select("photos").maybeSingle(),
    );
    if (!gone) return failure("Someone else removed this person first.");
    await removePhotos(
      person.db,
      PHOTO_ROWS.parse(gone.photos).map((photo) => photo.file),
    );
    return success(null);
  });
