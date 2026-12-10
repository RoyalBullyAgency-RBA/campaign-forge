// A client's People: each person's row, with their voice and their photos, and the photos' files
// in the photos bucket. Each test acts as its own users.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { newUser, type TestUser } from "../support/database";
import { onTeam, type Role } from "../team";

async function teammate(name: string, role: Role): Promise<TestUser> {
  const user = await newUser();
  await onTeam(user.id, name, role);
  return user;
}

async function add(by: TestUser, name: string): Promise<string> {
  const { data, error } = await by.db.from("clients").insert({ name }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** The first bytes of a PNG, which is all the bucket looks at. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Puts a photo's file under this client, as a save does, and says where it is. */
async function upload(by: TestUser, client: string): Promise<string> {
  const file = `${client}/${randomUUID()}`;
  const { error } = await by.db.storage
    .from("photos")
    .upload(file, PNG, { contentType: "image/png" });
  if (error) throw new Error(error.message);
  return file;
}

/** A person as the app adds one: a stock voice, and these photos. */
const person = (client: string, files: string[] = []) => ({
  client_id: client,
  name: "Nora Lindqvist",
  title: "Owner",
  voice_id: "cjVigY5qzO86Huf0OWal",
  voice_name: "Eric - Smooth, Trustworthy",
  voice_kind: "default" as const,
  photos: files.map((file, at) => ({ file, name: `nora-${at}.png` })),
});

async function addPerson(by: TestUser, client: string, files: string[] = []): Promise<string> {
  const { data, error } = await by.db
    .from("people")
    .insert(person(client, files))
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

describe("a client's people", () => {
  it("lets a member add a person with photos and a voice, and marks the client edited by them", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(owner, "Lakeview Plumbing");
    const front = await upload(member, id);
    const side = await upload(member, id);

    await addPerson(member, id, [front, side]);

    const read = await owner.db
      .from("people")
      .select("name, title, voice_id, voice_name, voice_kind, photos, version")
      .eq("client_id", id)
      .single();
    expect(read.error).toBeNull();
    expect(read.data).toEqual({
      name: "Nora Lindqvist",
      title: "Owner",
      voice_id: "cjVigY5qzO86Huf0OWal",
      voice_name: "Eric - Smooth, Trustworthy",
      voice_kind: "default",
      photos: [
        { file: front, name: "nora-0.png" },
        { file: side, name: "nora-1.png" },
      ],
      version: 1,
    });
    const client = await owner.db
      .from("clients")
      .select("edited_by_name, version")
      .eq("id", id)
      .single();
    expect(client.data).toEqual({ edited_by_name: "Jordan Reyes", version: 1 });

    const signed = await owner.db.storage.from("photos").createSignedUrl(front, 60);
    expect(signed.error).toBeNull();
  });

  it("changes a person's voice over the version read, and not over one saved since", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await addPerson(owner, await add(owner, "Riverside Roofing"));
    const change = (by: TestUser, read: number) =>
      by.db
        .from("people")
        .update({
          voice_id: "g6Pe0XvS4kDa9NhJ2mQi",
          voice_name: "Gruff contractor",
          voice_kind: "designed",
          version: read + 1,
        })
        .eq("id", id)
        .eq("version", read)
        .select("voice_name");

    const first = await change(member, 1);
    expect(first.error).toBeNull();
    expect(first.data).toEqual([{ voice_name: "Gruff contractor" }]);
    const late = await change(owner, 1);
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);
  });

  it("lets a member type how a person's name sounds, and put it back to being read as written", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await add(owner, "Riverside Roofing");
    const added = await member.db
      .from("people")
      .insert({ ...person(client), say_as: "NOR-uh LIND-kvist" })
      .select("id, say_as")
      .single();
    expect(added.error).toBeNull();
    expect(added.data?.say_as).toBe("NOR-uh LIND-kvist");
    const id = added.data?.id ?? "";

    const respelled = await member.db
      .from("people")
      .update({ say_as: "NOR-ah LIND-kvist", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("say_as");
    expect(respelled.error).toBeNull();
    expect(respelled.data).toEqual([{ say_as: "NOR-ah LIND-kvist" }]);

    const asWritten = await owner.db
      .from("people")
      .update({ say_as: null, version: 3 })
      .eq("id", id)
      .eq("version", 2)
      .select("say_as");
    expect(asWritten.error).toBeNull();
    expect(asWritten.data).toEqual([{ say_as: null }]);
  });

  it("refuses a blank or long way a name sounds", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    for (const sayAs of ["   ", "a".repeat(121)]) {
      const refused = await owner.db
        .from("people")
        .insert({ ...person(client), say_as: sayAs })
        .select("id");
      expect(refused.error).not.toBeNull();
    }
  });

  it("lets a member remove a person", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await add(owner, "Riverside Roofing");
    const id = await addPerson(owner, client, [await upload(owner, client)]);

    const removed = await member.db.from("people").delete().eq("id", id).select("photos");
    expect(removed.error).toBeNull();
    expect(removed.data).toHaveLength(1);
    const left = await owner.db.from("people").select("id").eq("client_id", client);
    expect(left.data).toEqual([]);
  });

  it("keeps a person on the client they were added to, with only that client's photos", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Riverside Roofing");
    const other = await add(owner, "Summit Pest Control");
    const theirs = await upload(owner, other);

    const borrowed = await owner.db
      .from("people")
      .insert(person(id, [theirs]))
      .select("id");
    expect(borrowed.error?.message).toMatch(/photos_are_the_clients_own/);

    const twice = await upload(owner, id);
    const repeated = await owner.db
      .from("people")
      .insert(person(id, [twice, twice]))
      .select("id");
    expect(repeated.error?.message).toMatch(/photos_are_the_clients_own/);

    const person1 = await addPerson(owner, id);
    const moved = await owner.db
      .from("people")
      .update({ client_id: other, version: 2 })
      .eq("id", person1)
      .eq("version", 1)
      .select("id");
    expect(moved.error).not.toBeNull();
  });

  it("refuses a person with no name, and a voice that isn't one of ElevenLabs' ids", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Riverside Roofing");
    const nameless = await owner.db
      .from("people")
      .insert({ ...person(id), name: "  " })
      .select("id");
    expect(nameless.error).not.toBeNull();
    const voiceless = await owner.db
      .from("people")
      .insert({ ...person(id), voice_id: "../v1/user" })
      .select("id");
    expect(voiceless.error).not.toBeNull();
  });

  it("goes with its client, when an owner deletes the client", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    await addPerson(owner, client);
    await addPerson(owner, client);

    const deleted = await owner.db.from("clients").delete().eq("id", client).select("id");
    expect(deleted.error).toBeNull();
    expect(deleted.data).toHaveLength(1);
    const left = await owner.db.from("people").select("id").eq("client_id", client);
    expect(left.data).toEqual([]);
  });

  it("keeps a photo file only under a client, and only one that's a photo", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Riverside Roofing");

    const nowhere = await owner.db.storage
      .from("photos")
      .upload(`${randomUUID()}/${randomUUID()}`, PNG, { contentType: "image/png" });
    expect(nowhere.error).not.toBeNull();

    const svg = await owner.db.storage
      .from("photos")
      .upload(`${id}/${randomUUID()}`, Buffer.from("<svg/>"), {
        contentType: "image/svg+xml",
      });
    expect(svg.error).not.toBeNull();
  });

  it("keeps an account that isn't on the team from a client's people and their photos", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    const file = await upload(owner, client);
    const id = await addPerson(owner, client, [file]);
    const stranger = await newUser();

    const read = await stranger.db.from("people").select("id").eq("id", id);
    expect(read.data ?? []).toEqual([]);
    const added = await stranger.db.from("people").insert(person(client)).select("id");
    expect(added.error).not.toBeNull();
    const changed = await stranger.db
      .from("people")
      .update({ name: "Someone else", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(changed.data ?? []).toEqual([]);
    const removed = await stranger.db.from("people").delete().eq("id", id).select("id");
    expect(removed.data ?? []).toEqual([]);

    const signed = await stranger.db.storage.from("photos").createSignedUrl(file, 60);
    expect(signed.error).not.toBeNull();
    const uploaded = await stranger.db.storage
      .from("photos")
      .upload(`${client}/${randomUUID()}`, PNG, { contentType: "image/png" });
    expect(uploaded.error).not.toBeNull();
    const gone = await stranger.db.storage.from("photos").remove([file]);
    expect(gone.data ?? []).toEqual([]);

    const still = await owner.db.from("people").select("name").eq("id", id).single();
    expect(still.data).toEqual({ name: "Nora Lindqvist" });
  });
});
