// People a test puts on a client of its own, as a teammate would have added them on its Profile:
// a name, a title, photos kept in the photos bucket, a voice from the ElevenLabs account, and how
// their name is said.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

import type { Database } from "@/database.types";
import { kindOf } from "@/lib/voices";

import type { FakeVoice } from "./fakes/elevenlabs.ts";
import { local } from "./support/database";

/** A client that skips row level security, for setting a test's world up. Never the app's. */
export function admin() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

/** A photo as a test gives it: the file's name and its bytes. */
export type Photo = { name: string; mimeType: string; buffer: Buffer };

export type NewPerson = {
  name: string;
  title?: string;
  /** Their voice, one of the fake account's. */
  voice: FakeVoice;
  photos?: Photo[];
  /** How their name is said, typed the way it sounds, when it isn't read as written. */
  sayAs?: string;
};

/** These photos kept in the photos bucket under this client, as a row holds them, in order. */
export async function keptPhotos(
  client: string,
  photos: Photo[],
): Promise<{ file: string; name: string }[]> {
  const kept: { file: string; name: string }[] = [];
  for (const photo of photos) {
    const file = `${client}/${randomUUID()}`;
    const { error } = await admin()
      .storage.from("photos")
      .upload(file, photo.buffer, { contentType: photo.mimeType });
    if (error) throw new Error(error.message);
    kept.push({ file, name: photo.name });
  }
  return kept;
}

/** A person on this client, added after any it already has. Their id. */
export async function newPerson(client: string, person: NewPerson): Promise<string> {
  const photos = await keptPhotos(client, person.photos ?? []);
  const { data, error } = await admin()
    .from("people")
    .insert({
      client_id: client,
      name: person.name,
      title: person.title ?? null,
      voice_id: person.voice.voice_id,
      voice_name: person.voice.name,
      voice_kind: kindOf(person.voice.category),
      photos,
      say_as: person.sayAs ?? null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** Where this person's photos are kept, as their Profile orders them. */
export async function photosOf(person: string): Promise<string[]> {
  const { data, error } = await admin().from("people").select("photos").eq("id", person).single();
  if (error) throw new Error(error.message);
  const photos: unknown = data.photos;
  if (!Array.isArray(photos)) throw new Error("A person's photos are a list.");
  return photos.map((photo: unknown) => {
    if (typeof photo !== "object" || photo === null || !("file" in photo)) {
      throw new Error("Each photo names its file.");
    }
    return String(photo.file);
  });
}
