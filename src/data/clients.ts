// Clients, read from and saved to the database, as the shapes in src/domain/clients.ts.
import {
  emptyBrand,
  emptyBusiness,
  isBusinessField,
  missingForReady,
  type Card,
  type Client,
  type ClientSummary,
  type Fact,
  type FactField,
  type Opened,
  type Person,
  type Photo,
  type RefObject,
  type Unsure,
} from "@/domain/clients";
import { parseTimestamp } from "@/lib/clock";

import type { Json } from "./database.types";
import { FILES_BUCKET, db, everyRow, fromStorage, maybe, must, ok } from "./supabase";

// ---------------------------------------------------------------- reading

type FactRow = {
  id: string;
  field: FactField;
  value: string;
  label: string | null;
  storage_path: string | null;
  unsure: boolean;
  unsure_note: string | null;
  unsure_source: string | null;
  position: number;
};

type PhotoRow = { id: string; storage_path: string; file_name: string; position: number };

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position;

function toFact(row: FactRow): Fact {
  return {
    id: row.id,
    value: row.value,
    label: row.label,
    unsure: row.unsure ? { note: row.unsure_note, source: row.unsure_source } : null,
  };
}

function toPhotos(rows: PhotoRow[]): Photo[] {
  return [...rows]
    .sort(byPosition)
    .map((p) => ({ id: p.id, storagePath: p.storage_path, fileName: p.file_name }));
}

function summary(row: {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  updated_by_name: string;
  client_facts: { field: FactField; unsure: boolean }[];
}): ClientSummary {
  return {
    id: row.id,
    name: row.name,
    createdAt: parseTimestamp(row.created_at),
    updatedAt: parseTimestamp(row.updated_at),
    updatedBy: row.updated_by_name,
    missing: missingForReady(row.client_facts),
    unsureCount: row.client_facts.filter((f) => f.unsure).length,
  };
}

export async function listClients(): Promise<ClientSummary[]> {
  const rows = await everyRow(() =>
    db()
      .from("clients")
      .select("id, name, created_at, updated_at, updated_by_name, client_facts(field, unsure)", {
        count: "exact",
      })
      .order("name")
      .order("id"),
  );
  return rows.map(summary);
}

/** The whole client, or null when it doesn't exist (or was deleted). */
export async function getClient(id: string): Promise<Client | null> {
  const row = maybe(
    await db()
      .from("clients")
      .select(
        `id, name, created_at, updated_at, updated_by_name, version, business_version, brand_version,
         client_facts(id, field, position, value, label, storage_path, unsure, unsure_note, unsure_source),
         people(id, version, name, title, voice_id, sounds_like, ipa, created_at, photos(id, storage_path, file_name, position)),
         reference_objects(id, version, name, created_at, photos(id, storage_path, file_name, position))`,
      )
      .eq("id", id)
      .maybeSingle(),
  );
  if (!row) return null;

  const business = emptyBusiness();
  const brand = emptyBrand();
  for (const f of [...row.client_facts].sort(byPosition)) {
    if (f.field === "logo") {
      if (f.storage_path === null) throw new Error(`Logo ${f.id} has no file`);
      brand.logo.push({ ...toFact(f), storagePath: f.storage_path });
    } else if (isBusinessField(f.field)) business[f.field].push(toFact(f));
    else brand[f.field].push(toFact(f));
  }

  const byCreated = (a: { created_at: string }, b: { created_at: string }) =>
    a.created_at.localeCompare(b.created_at);

  const people: Person[] = [...row.people].sort(byCreated).map((p) => ({
    id: p.id,
    version: p.version,
    name: p.name,
    title: p.title,
    voiceId: p.voice_id,
    soundsLike: p.sounds_like,
    ipa: p.ipa,
    photos: toPhotos(p.photos),
  }));

  const objects: RefObject[] = [...row.reference_objects].sort(byCreated).map((o) => ({
    id: o.id,
    version: o.version,
    name: o.name,
    photos: toPhotos(o.photos),
  }));

  return {
    ...summary(row),
    version: row.version,
    cardVersions: { business: row.business_version, brand: row.brand_version },
    business,
    brand,
    people,
    objects,
  };
}

// ---------------------------------------------------------------- files

/** A file already in storage, or one picked in the browser that isn't uploaded yet. */
export type FileInput =
  { kind: "stored"; storagePath: string; fileName: string } | { kind: "new"; file: File };

const safeName = (name: string) => name.replace(/[^\w.-]+/g, "-").slice(-120) || "file";

async function upload(clientId: string, files: FileInput[]): Promise<Map<FileInput, string>> {
  const paths = new Map<FileInput, string>();
  for (const f of files) {
    if (f.kind === "stored") {
      paths.set(f, f.storagePath);
      continue;
    }
    const path = `${clientId}/${crypto.randomUUID()}-${safeName(f.file.name)}`;
    ok(await db().storage.from(FILES_BUCKET).upload(path, f.file, { contentType: f.file.type }));
    paths.set(f, path);
  }
  return paths;
}

async function removeFiles(paths: string[]) {
  if (paths.length === 0) return;
  ok(await db().storage.from(FILES_BUCKET).remove(paths));
}

const fileName = (f: FileInput) => (f.kind === "stored" ? f.fileName : f.file.name);

/**
 * Uploads the new files, runs `save` with their storage paths, then deletes the files the save
 * dropped. If the save fails, the files it uploaded are deleted again.
 */
async function withFiles<T>(
  clientId: string,
  files: FileInput[],
  before: string[],
  save: (paths: Map<FileInput, string>) => Promise<T>,
): Promise<T> {
  const paths = await upload(clientId, files);
  const uploaded = files.flatMap((f) => (f.kind === "new" ? [paths.get(f) ?? ""] : []));
  let saved: T;
  try {
    saved = await save(paths);
  } catch (error) {
    await removeFiles(uploaded.filter(Boolean));
    throw error;
  }
  const kept = new Set(paths.values());
  await removeFiles(before.filter((p) => !kept.has(p)));
  return saved;
}

/** Short-lived links for showing stored images. */
export async function fileUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const rows = fromStorage(
    await db()
      .storage.from(FILES_BUCKET)
      .createSignedUrls(paths, 60 * 60),
  );
  const urls: Record<string, string> = {};
  for (const r of rows) if (r.path && r.signedUrl) urls[r.path] = r.signedUrl;
  return urls;
}

// ---------------------------------------------------------------- writing

export async function createClient(name: string): Promise<string> {
  const row = must(await db().from("clients").insert({ name: name.trim() }).select("id").single());
  return row.id;
}

/** Shown when a save is refused because someone else saved the same thing first. */
const STALE =
  "Someone else changed this while you were editing. Reload the page to see their change, then make yours again.";

/** Renames the client its editor opened, and returns the version the rename left. */
export async function renameClient(opened: Opened, name: string): Promise<number> {
  const renamed = maybe(
    await db()
      .from("clients")
      .update({ name: name.trim(), version: opened.version + 1 })
      .eq("id", opened.id)
      .eq("version", opened.version)
      .select("version")
      .maybeSingle(),
  );
  if (!renamed) throw new Error(STALE);
  return renamed.version;
}

/** Deletes the client, everything it holds, and its files. */
export async function deleteClient(client: Client) {
  const paths = [
    ...client.brand.logo.map((l) => l.storagePath),
    ...client.people.flatMap((p) => p.photos.map((ph) => ph.storagePath)),
    ...client.objects.flatMap((o) => o.photos.map((ph) => ph.storagePath)),
  ];
  const deleted = maybe(
    await db().from("clients").delete().eq("id", client.id).select("id").maybeSingle(),
  );
  if (!deleted) throw new Error("Only an owner or admin can delete a client");
  await removeFiles(paths);
}

/** One entry in a card being saved. A logo carries its file; nothing else can. */
export type FactInput =
  | {
      field: Exclude<FactField, "logo">;
      value: string;
      label: string | null;
      unsure: Unsure | null;
    }
  | { field: "logo"; file: FileInput; label: string | null; unsure: Unsure | null };

/**
 * Replaces everything on one card (business or brand) with `facts`, in order. `read` is the
 * card's version when its editor opened it.
 */
export async function saveCard(client: Client, card: Card, facts: FactInput[], read: number) {
  const files = facts.flatMap((f) => (f.field === "logo" ? [f.file] : []));
  const before = card === "brand" ? client.brand.logo.map((l) => l.storagePath) : [];
  await withFiles(client.id, files, before, async (paths) => {
    const payload: Json = facts.map((f) => ({
      field: f.field,
      value: f.field === "logo" ? fileName(f.file) : f.value,
      label: f.label,
      ...(f.field === "logo" ? { storage_path: paths.get(f.file) ?? null } : {}),
      ...(f.unsure ? { unsure: { note: f.unsure.note, source: f.unsure.source } } : {}),
    }));
    ok(
      await db().rpc("save_facts", {
        target_client: client.id,
        card,
        facts: payload,
        read_version: read,
      }),
    );
  });
}

export type PersonInput = {
  /** The person the editor opened, or null for a new one. */
  opened: Opened | null;
  name: string;
  title: string;
  soundsLike: string;
  ipa: string;
  photos: FileInput[];
};

export async function savePerson(client: Client, person: PersonInput): Promise<string> {
  const before =
    client.people.find((p) => p.id === person.opened?.id)?.photos.map((p) => p.storagePath) ?? [];
  return withFiles(client.id, person.photos, before, async (paths) =>
    must(
      await db().rpc("save_person", {
        target_client: client.id,
        person: {
          ...(person.opened ?? {}),
          name: person.name,
          title: person.title,
          sounds_like: person.soundsLike,
          ipa: person.ipa,
        },
        person_photos: person.photos.map((f) => ({
          storage_path: paths.get(f) ?? null,
          file_name: fileName(f),
        })),
      }),
    ),
  );
}

export async function removePerson(person: Person) {
  ok(await db().from("people").delete().eq("id", person.id));
  await removeFiles(person.photos.map((p) => p.storagePath));
}

export async function setVoice(personId: string, voiceId: string) {
  ok(await db().rpc("set_voice", { target_person: personId, new_voice: voiceId }));
}

export type ObjectInput = {
  /** The object the editor opened, or null for a new one. */
  opened: Opened | null;
  name: string;
  photos: FileInput[];
};

export async function saveObject(client: Client, object: ObjectInput): Promise<string> {
  const before =
    client.objects.find((o) => o.id === object.opened?.id)?.photos.map((p) => p.storagePath) ?? [];
  return withFiles(client.id, object.photos, before, async (paths) =>
    must(
      await db().rpc("save_object", {
        target_client: client.id,
        ...(object.opened
          ? { existing_object: object.opened.id, read_version: object.opened.version }
          : {}),
        object_name: object.name,
        object_photos: object.photos.map((f) => ({
          storage_path: paths.get(f) ?? null,
          file_name: fileName(f),
        })),
      }),
    ),
  );
}

export async function removeObject(object: RefObject) {
  ok(await db().from("reference_objects").delete().eq("id", object.id));
  await removeFiles(object.photos.map((p) => p.storagePath));
}
