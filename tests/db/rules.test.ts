// The database's own rules: who may see and change what, and which states it refuses to store.
import { describe, expect, it } from "vitest";

import type { Json } from "@/data/database.types";

import { anon, as, stranger, unique } from "./helpers";

async function newClient(who: "owner" | "member" = "member") {
  const db = await as(who);
  const { data, error } = await db
    .from("clients")
    .insert({ name: unique("Client") })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return { db, client: data };
}

describe("who sees clients", () => {
  it("a team member sees them; a signed-up stranger and a visitor see none and add none", async () => {
    const { client } = await newClient();
    const outsider = await as("outsider");
    expect((await outsider.from("clients").select("id").eq("id", client.id)).data).toEqual([]);
    expect((await outsider.from("clients").insert({ name: "Sneaky" })).error).not.toBeNull();
    expect((await anon().from("clients").select("id")).data).toEqual([]);
    const fresh = await stranger();
    expect((await fresh.from("clients").select("id")).data).toEqual([]);
  });

  it("stamps who edited the client and when", async () => {
    const { client } = await newClient("owner");
    expect(client.updated_by_name).toBe("Olivia Owner");
  });
});

describe("deleting a client", () => {
  it("a member can't; an admin can", async () => {
    const { client } = await newClient();
    const member = await as("member");
    expect((await member.from("clients").delete().eq("id", client.id).select()).data).toEqual([]);
    const admin = await as("admin");
    expect((await admin.from("clients").delete().eq("id", client.id).select()).data).toHaveLength(
      1,
    );
  });
});

describe("facts", () => {
  it("save_facts replaces one card and keeps the order given", async () => {
    const { db, client } = await newClient();
    const save = (facts: Json[], read: number) =>
      db.rpc("save_facts", {
        target_client: client.id,
        card: "business",
        facts,
        read_version: read,
      });
    expect(
      (
        await save(
          [
            { field: "name_in_content", value: "Riverside Roofing" },
            { field: "phone", value: "555-0101", label: "Google" },
            { field: "phone", value: "555-0102", unsure: { note: "Old", source: "Facebook" } },
          ],
          1,
        )
      ).error,
    ).toBeNull();
    expect((await save([{ field: "phone", value: "555-0199" }], 2)).error).toBeNull();
    const { data } = await db
      .from("client_facts")
      .select("field, value, position")
      .eq("client_id", client.id);
    expect(data).toEqual([{ field: "phone", value: "555-0199", position: 0 }]);
  });

  it("refuses a fact from another card, a bad color, a label on an email, and two names", async () => {
    const { db, client } = await newClient();
    const save = (card: string, facts: Json[]) =>
      db.rpc("save_facts", { target_client: client.id, card, facts, read_version: 1 });
    expect((await save("business", [{ field: "color", value: "#FFFFFF" }])).error?.message).toMatch(
      /can only be one of/,
    );
    expect((await save("brand", [{ field: "color", value: "blue" }])).error?.message).toMatch(
      /colors_are_hex/,
    );
    expect(
      (await save("business", [{ field: "email", value: "a@b.c", label: "x" }])).error?.message,
    ).toMatch(/only_phones_logos_colors_have_labels/);
    expect(
      (
        await save("business", [
          { field: "name_in_content", value: "A" },
          { field: "name_in_content", value: "B" },
        ])
      ).error?.message,
    ).toMatch(/one_name_in_content/);
  });

  it("refuses a not-sure note on a fact that isn't marked not sure, and a logo without a file", async () => {
    const { db, client } = await newClient();
    const note = await db.from("client_facts").insert({
      client_id: client.id,
      field: "phone",
      position: 0,
      value: "555",
      unsure: false,
      unsure_note: "hm",
    });
    expect(note.error?.message).toMatch(/only_unsure_has_notes/);
    const logo = await db
      .from("client_facts")
      .insert({ client_id: client.id, field: "logo", position: 0, value: "logo.png" });
    expect(logo.error?.message).toMatch(/logos_and_only_logos_have_files/);
  });
});

describe("two people saving the same thing", () => {
  const STALE = /Someone else changed this while you were editing/;

  it("a card: the second save of the version both read is refused, and the first one stands", async () => {
    const { db: first, client } = await newClient();
    const second = await as("owner");
    const save = (db: typeof first, card: string, value: string) =>
      db.rpc("save_facts", {
        target_client: client.id,
        card,
        facts: [card === "brand" ? { field: "tagline", value } : { field: "phone", value }],
        read_version: 1,
      });
    expect((await save(first, "business", "555-0101")).error).toBeNull();
    expect((await save(second, "business", "555-0202")).error?.message).toMatch(STALE);
    const { data } = await first.from("client_facts").select("value").eq("client_id", client.id);
    expect(data).toEqual([{ value: "555-0101" }]);
    // The other card wasn't touched, so its version is still the one both read.
    expect((await save(second, "brand", "Built to last")).error).toBeNull();
  });

  it("a client's name: the second rename from the version both read changes nothing", async () => {
    const { db, client } = await newClient();
    const rename = (name: string) =>
      db
        .from("clients")
        .update({ name, version: client.version + 1 })
        .eq("id", client.id)
        .eq("version", client.version)
        .select("name");
    expect((await rename("First")).data).toEqual([{ name: "First" }]);
    expect((await rename("Second")).data).toEqual([]);
  });

  it("a person: saved only with the version that was read, and picking a voice doesn't use one up", async () => {
    const { db, client } = await newClient();
    const save = (person: Json) =>
      db.rpc("save_person", { target_client: client.id, person, person_photos: [] });
    const id = (await save({ name: "Dale" })).data;
    expect(id).toEqual(expect.any(String));
    expect(
      (await db.rpc("set_voice", { target_person: id ?? "", new_voice: "voice1" })).error,
    ).toBe(null);
    expect((await save({ id, version: 1, name: "Dale W" })).error).toBeNull();
    expect((await save({ id, version: 1, name: "Dayl" })).error?.message).toMatch(STALE);
    expect((await save({ id, name: "No version" })).error?.message).toMatch(STALE);
    const { data } = await db
      .from("people")
      .select("name, voice_id, version")
      .eq("id", id ?? "");
    expect(data).toEqual([{ name: "Dale W", voice_id: "voice1", version: 2 }]);
  });

  it("a reference object: saved only with the version that was read", async () => {
    const { db, client } = await newClient();
    const save = (name: string, existing?: { existing_object: string; read_version?: number }) =>
      db.rpc("save_object", {
        target_client: client.id,
        object_name: name,
        object_photos: [],
        ...existing,
      });
    const id = (await save("Truck")).data ?? "";
    expect((await save("Red truck", { existing_object: id, read_version: 1 })).error).toBeNull();
    expect(
      (await save("Blue truck", { existing_object: id, read_version: 1 })).error?.message,
    ).toMatch(STALE);
    expect((await save("No version", { existing_object: id })).error?.message).toMatch(STALE);
    const { data } = await db.from("reference_objects").select("name, version").eq("id", id);
    expect(data).toEqual([{ name: "Red truck", version: 2 }]);
  });
});

describe("photos", () => {
  it("belong to exactly one person or object, of the same client", async () => {
    const { db, client } = await newClient();
    const other = (await newClient()).client;
    const person = (
      await db.rpc("save_person", {
        target_client: client.id,
        person: { name: "Dale" },
        person_photos: [],
      })
    ).data;
    const object = (
      await db.rpc("save_object", {
        target_client: client.id,
        object_name: "Truck",
        object_photos: [],
      })
    ).data;
    const photo = (extra: object) =>
      db.from("photos").insert({
        client_id: client.id,
        position: 0,
        storage_path: `${client.id}/${crypto.randomUUID()}.jpg`,
        file_name: "a.jpg",
        ...extra,
      });
    expect((await photo({})).error?.message).toMatch(/one_owner/);
    expect((await photo({ person_id: person, object_id: object })).error?.message).toMatch(
      /one_owner/,
    );
    expect((await photo({ person_id: person })).error).toBeNull();
    const crossed = await db.from("photos").insert({
      client_id: other.id,
      person_id: person,
      position: 0,
      storage_path: `${other.id}/${crypto.randomUUID()}.jpg`,
      file_name: "a.jpg",
    });
    expect(crossed.error?.message).toMatch(/foreign key/);
  });
});

describe("the team", () => {
  it("only managers see and create invites, and only an owner hands out owner", async () => {
    const member = await as("member");
    const admin = await as("admin");
    const owner = await as("owner");
    const ids = {
      admin: "00000000-0000-4000-8000-000000000002",
      owner: "00000000-0000-4000-8000-000000000001",
      member: "00000000-0000-4000-8000-000000000003",
    };
    expect(
      (await member.from("invites").insert({ role: "member", created_by: ids.member })).error,
    ).not.toBeNull();
    expect(
      (await admin.from("invites").insert({ role: "owner", created_by: ids.admin })).error,
    ).not.toBeNull();
    expect(
      (await admin.from("invites").insert({ role: "admin", created_by: ids.admin })).error,
    ).toBeNull();
    expect(
      (await owner.from("invites").insert({ role: "owner", created_by: ids.owner })).error,
    ).toBeNull();
    expect((await member.from("invites").select("id")).data).toEqual([]);
  });

  it("an invite link adds whoever opens it with its role, until it's revoked", async () => {
    const admin = await as("admin");
    const { data: invite } = await admin
      .from("invites")
      .insert({ role: "member", created_by: "00000000-0000-4000-8000-000000000002" })
      .select()
      .single();
    if (!invite) throw new Error("no invite");
    const fresh = await stranger();
    expect((await anon().rpc("invite_role", { invite_token: invite.token })).data).toBe("member");
    expect(
      (await fresh.rpc("accept_invite", { invite_token: invite.token, member_name: "New Person" }))
        .data,
    ).toBe("member");
    expect((await fresh.from("clients").select("id")).error).toBeNull();
    await admin.from("invites").delete().eq("id", invite.id);
    const late = await stranger();
    expect(
      (await late.rpc("accept_invite", { invite_token: invite.token, member_name: "Late" })).error
        ?.message,
    ).toMatch(/revoked/);
  });

  it("nobody changes their own role, and only an owner makes an owner", async () => {
    const admin = await as("admin");
    const member = await as("member");
    const memberId = "00000000-0000-4000-8000-000000000003";
    expect(
      (await admin.rpc("set_member_role", { member_id: memberId, new_role: "owner" })).error
        ?.message,
    ).toMatch(/Only an owner/);
    expect(
      (
        await admin.rpc("set_member_role", {
          member_id: "00000000-0000-4000-8000-000000000002",
          new_role: "member",
        })
      ).error?.message,
    ).toMatch(/your own role/);
    expect(
      (await member.rpc("remove_member", { member_id: "00000000-0000-4000-8000-000000000002" }))
        .error?.message,
    ).toMatch(/Only an owner or admin/);
  });
});
