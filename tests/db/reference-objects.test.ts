// A client's Reference objects: each object's row, with its name and its photos, which are kept in
// the photos bucket as people's are. Each test acts as its own users.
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

/** An object as the app adds one, with these photos. */
const object = (client: string, files: string[] = []) => ({
  client_id: client,
  name: "Roof cricket",
  photos: files.map((file, at) => ({ file, name: `cricket-${at}.png` })),
});

async function addObject(by: TestUser, client: string, files: string[] = []): Promise<string> {
  const { data, error } = await by.db
    .from("reference_objects")
    .insert(object(client, files))
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
}

/** When the client was last edited, and its version. */
async function edited(by: TestUser, client: string) {
  const { data, error } = await by.db
    .from("clients")
    .select("edited_at, version")
    .eq("id", client)
    .single();
  if (error) throw new Error(error.message);
  return data;
}

describe("a client's reference objects", () => {
  it("lets a member add an object with photos, and marks the client edited, keeping its version", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await add(owner, "Riverside Roofing");
    const before = await edited(owner, client);
    const front = await upload(member, client);
    const side = await upload(member, client);

    await addObject(member, client, [front, side]);

    const read = await owner.db
      .from("reference_objects")
      .select("name, photos, version")
      .eq("client_id", client)
      .single();
    expect(read.error).toBeNull();
    expect(read.data).toEqual({
      name: "Roof cricket",
      photos: [
        { file: front, name: "cricket-0.png" },
        { file: side, name: "cricket-1.png" },
      ],
      version: 1,
    });
    const after = await edited(owner, client);
    expect(after.version).toBe(before.version);
    expect(Date.parse(after.edited_at)).toBeGreaterThanOrEqual(Date.parse(before.edited_at));
  });

  it("renames an object and lets go of a photo over the version read, and not over one saved since", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await add(owner, "Riverside Roofing");
    const front = await upload(owner, client);
    const side = await upload(owner, client);
    const id = await addObject(owner, client, [front, side]);
    const save = (by: TestUser, read: number, name: string) =>
      by.db
        .from("reference_objects")
        .update({ name, photos: [{ file: front, name: "cricket-0.png" }], version: read + 1 })
        .eq("id", id)
        .eq("version", read)
        .select("name, photos");

    const first = await save(member, 1, "Chimney cricket");
    expect(first.error).toBeNull();
    expect(first.data).toEqual([
      { name: "Chimney cricket", photos: [{ file: front, name: "cricket-0.png" }] },
    ]);
    const late = await save(owner, 1, "Saddle");
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);
  });

  it("lets a member delete an object", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await add(owner, "Riverside Roofing");
    const id = await addObject(owner, client, [await upload(owner, client)]);
    const kept = await addObject(owner, client);

    const deleted = await member.db
      .from("reference_objects")
      .delete()
      .eq("id", id)
      .select("photos");
    expect(deleted.error).toBeNull();
    expect(deleted.data).toHaveLength(1);
    const left = await owner.db.from("reference_objects").select("id").eq("client_id", client);
    expect(left.data).toEqual([{ id: kept }]);
  });

  it("refuses an object with a blank or long name", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    for (const name of ["   ", "a".repeat(81)]) {
      const refused = await owner.db
        .from("reference_objects")
        .insert({ ...object(client), name })
        .select("id");
      expect(refused.error).not.toBeNull();
    }
  });

  it("keeps an object on the client it was added to, with only that client's photos", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    const other = await add(owner, "Summit Pest Control");

    const borrowed = await owner.db
      .from("reference_objects")
      .insert(object(client, [await upload(owner, other)]))
      .select("id");
    expect(borrowed.error?.message).toMatch(/photos_are_the_clients_own/);

    const twice = await upload(owner, client);
    const repeated = await owner.db
      .from("reference_objects")
      .insert(object(client, [twice, twice]))
      .select("id");
    expect(repeated.error?.message).toMatch(/photos_are_the_clients_own/);

    const id = await addObject(owner, client);
    const moved = await owner.db
      .from("reference_objects")
      .update({ client_id: other, version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(moved.error).not.toBeNull();
  });

  it("goes with its client, when an owner deletes the client", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    await addObject(owner, client);
    await addObject(owner, client);

    const deleted = await owner.db.from("clients").delete().eq("id", client).select("id");
    expect(deleted.error).toBeNull();
    expect(deleted.data).toHaveLength(1);
    const left = await owner.db.from("reference_objects").select("id").eq("client_id", client);
    expect(left.data).toEqual([]);
  });

  it("keeps an account that isn't on the team from a client's objects", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await add(owner, "Riverside Roofing");
    const id = await addObject(owner, client, [await upload(owner, client)]);
    const stranger = await newUser();

    const read = await stranger.db.from("reference_objects").select("id").eq("id", id);
    expect(read.data ?? []).toEqual([]);
    const added = await stranger.db.from("reference_objects").insert(object(client)).select("id");
    expect(added.error).not.toBeNull();
    const changed = await stranger.db
      .from("reference_objects")
      .update({ name: "Something else", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(changed.data ?? []).toEqual([]);
    const deleted = await stranger.db.from("reference_objects").delete().eq("id", id).select("id");
    expect(deleted.data ?? []).toEqual([]);

    const still = await owner.db.from("reference_objects").select("name").eq("id", id).single();
    expect(still.data).toEqual({ name: "Roof cricket" });
  });
});
