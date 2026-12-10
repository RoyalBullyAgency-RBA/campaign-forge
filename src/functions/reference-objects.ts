// A client's Reference objects: things that appear in its content and never speak, such as a roof
// cricket or the company truck. Each has a name and photos, and no voice. Any teammate reads them,
// adds one, renames one or changes its photos over the version they read, and deletes one. The
// database holds who may (supabase/migrations/); the photos' files are kept as people's are
// (src/server/photos.ts).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { KEPT_PHOTOS, PHOTO_ROWS, PHOTOS_MAX, tooManyPhotos } from "@/lib/photos";
import { OBJECT_NAME_LENGTH } from "@/lib/reference-objects";
import { failure, success, type Result } from "@/lib/result";
import { everyRow, maybe, must } from "@/server/db";
import { keepPhotos, photoLinks, removePhotos, type PhotoRow } from "@/server/photos";
import { someone } from "@/server/session";

/** An object's photo: where it's kept, the name it was picked with, and a link to it. */
export type ObjectPhoto = PhotoRow & { url: string };

/** A reference object as its row on the Profile shows it. */
export type ReferenceObject = {
  id: string;
  name: string;
  photos: ObjectPhoto[];
  version: number;
};

/** What a save that would give an object more photos than it can have is told. */
const TOO_MANY_PHOTOS = tooManyPhotos("An object");

/** What a save made over a version someone else has already saved over is told. */
const SAVED_FIRST = "Someone else saved this object first. Reload the page to see their changes.";

export const clientObjects = createServerFn({ method: "GET" })
  .validator(z.object({ client: z.string() }))
  .handler(async ({ data }): Promise<ReferenceObject[]> => {
    if (!z.uuid().safeParse(data.client).success) return [];
    const person = await someone();
    const rows = await everyRow(() =>
      person.db
        .from("reference_objects")
        .select("id, name, photos, version", { count: "exact" })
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
      photos: photos.map((photo) => ({ ...photo, url: links.get(photo.file) ?? "" })),
      version: row.version,
    }));
  });

/** An object's save, as objectForm() in src/lib/reference-objects.ts sends it. */
const OBJECT_FORM = z.instanceof(FormData).transform((form) => ({
  ...Object.fromEntries([...form.entries()].filter(([name]) => name !== "photo")),
  photos: form.getAll("photo"),
}));

const OBJECT = {
  name: z.string().trim().min(1).max(OBJECT_NAME_LENGTH),
  kept: KEPT_PHOTOS,
  photos: z.array(z.instanceof(File)),
};

export const addObject = createServerFn({ method: "POST" })
  .validator(OBJECT_FORM.pipe(z.object({ client: z.uuid(), ...OBJECT })))
  .handler(async ({ data }): Promise<Result<string>> => {
    const person = await someone();
    if (data.photos.length > PHOTOS_MAX) return failure(TOO_MANY_PHOTOS);
    const photos = await keepPhotos(person.db, data.client, data.photos);
    if (!photos.ok) return photos;
    try {
      const added = must(
        await person.db
          .from("reference_objects")
          .insert({ client_id: data.client, name: data.name, photos: photos.value })
          .select("id")
          .single(),
      );
      return success(added.id);
    } catch (error) {
      // An object that wasn't added keeps no photos.
      await removePhotos(
        person.db,
        photos.value.map((photo) => photo.file),
      );
      throw error;
    }
  });

export const saveObject = createServerFn({ method: "POST" })
  .validator(
    OBJECT_FORM.pipe(
      z.object({
        id: z.uuid(),
        version: z
          .string()
          .transform((text) => Number(text))
          .pipe(z.number().int()),
        ...OBJECT,
      }),
    ),
  )
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const held = maybe(
      await person.db
        .from("reference_objects")
        .select("client_id, photos")
        .eq("id", data.id)
        .eq("version", data.version)
        .maybeSingle(),
    );
    if (!held) return failure(SAVED_FIRST);
    const had = PHOTO_ROWS.parse(held.photos);
    const kept = data.kept.flatMap((file) => had.filter((photo) => photo.file === file));
    if (kept.length !== data.kept.length) return failure(SAVED_FIRST);
    if (kept.length + data.photos.length > PHOTOS_MAX) return failure(TOO_MANY_PHOTOS);

    const added = await keepPhotos(person.db, held.client_id, data.photos);
    if (!added.ok) return added;
    const saved = maybe(
      await person.db
        .from("reference_objects")
        .update({
          name: data.name,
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

/** Deletes an object and its photos from its client. */
export const deleteObject = createServerFn({ method: "POST" })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }): Promise<Result<null>> => {
    const person = await someone();
    const gone = maybe(
      await person.db
        .from("reference_objects")
        .delete()
        .eq("id", data.id)
        .select("photos")
        .maybeSingle(),
    );
    if (!gone) return failure("Someone else deleted this object first.");
    await removePhotos(
      person.db,
      PHOTO_ROWS.parse(gone.photos).map((photo) => photo.file),
    );
    return success(null);
  });
