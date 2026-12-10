// Clients: who may add one and who sees them, each acting as their own user.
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

describe("clients", () => {
  it("lets any teammate add a client by its name, as themselves", async () => {
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(member, "Harbor Lane Bakery");
    const { data, error } = await member.db
      .from("clients")
      .select("name, business_name, phone, version, edited_by")
      .eq("id", id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      name: "Harbor Lane Bakery",
      business_name: null,
      phone: null,
      version: 1,
      edited_by: member.id,
    });
  });

  it("shows a client one teammate adds to the rest of the team, with who last edited it", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(owner, "Lakeview Plumbing");
    const { data, error } = await member.db
      .from("clients")
      .select("name, edited_by_name")
      .eq("id", id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ name: "Lakeview Plumbing", edited_by_name: "Stefan" });
  });

  it("shows an account that isn't on the team no client, and lets it add none", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Summit Pest Control");
    const stranger = await newUser();

    const read = await stranger.db.from("clients").select("id").eq("id", id);
    expect(read.error).toBeNull();
    expect(read.data).toEqual([]);

    const added = await stranger.db.from("clients").insert({ name: "Not ours" });
    expect(added.error?.message).toMatch(/row-level security/);
  });

  it("takes only a name when a client is added", async () => {
    const owner = await teammate("Stefan", "owner");
    const other = await teammate("Priya Nair", "admin");
    const withFacts = await owner.db.from("clients").insert({ name: "Riverside", phone: "555" });
    expect(withFacts.error?.message).toMatch(/permission denied/);
    const asSomeoneElse = await owner.db
      .from("clients")
      .insert({ name: "Riverside", edited_by: other.id });
    expect(asSomeoneElse.error?.message).toMatch(/permission denied/);
  });

  it("leaves out who last edited a client once they've left the team", async () => {
    const owner = await teammate("Stefan", "owner");
    const leaving = await teammate("Jordan Reyes", "admin");
    const id = await add(leaving, "Summit Pest Control");
    const removed = await owner.db.rpc("remove_teammate", { teammate: leaving.id });
    expect(removed.error).toBeNull();
    const { data, error } = await owner.db
      .from("clients")
      .select("edited_by_name")
      .eq("id", id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ edited_by_name: null });
  });

  it("doesn't add a client without a name", async () => {
    const owner = await teammate("Stefan", "owner");
    const { error } = await owner.db.from("clients").insert({ name: "   " });
    expect(error?.message).toMatch(/check constraint/);
  });
});

describe("a client's business facts", () => {
  it("lets any teammate save them over the version they read, and marks them its last editor", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(owner, "Lakeview Plumbing");
    const saved = await member.db
      .from("clients")
      .update({
        business_name: "Lakeview Plumbing & Drain",
        phone: "(217) 555-0173",
        email: "office@lakeview.test",
        website: "lakeview.test",
        address: "12 Lake St, Springfield, IL 62701",
        version: 2,
      })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(saved.error).toBeNull();
    expect(saved.data).toEqual([{ id }]);

    const { data, error } = await owner.db
      .from("clients")
      .select("business_name, phone, email, website, address, version, edited_by, edited_by_name")
      .eq("id", id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      business_name: "Lakeview Plumbing & Drain",
      phone: "(217) 555-0173",
      email: "office@lakeview.test",
      website: "lakeview.test",
      address: "12 Lake St, Springfield, IL 62701",
      version: 2,
      edited_by: member.id,
      edited_by_name: "Jordan Reyes",
    });
  });

  it("marks when a client was last edited", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Summit Pest Control");
    const before = await owner.db.from("clients").select("edited_at").eq("id", id).single();
    expect(before.error).toBeNull();
    const saved = await owner.db
      .from("clients")
      .update({ phone: "(217) 555-0100", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("edited_at")
      .single();
    expect(saved.error).toBeNull();
    expect(saved.data?.edited_at).not.toBe(before.data?.edited_at);
  });

  it("changes nothing once someone else has saved first", async () => {
    const owner = await teammate("Stefan", "owner");
    const admin = await teammate("Priya Nair", "admin");
    const id = await add(owner, "Riverside Roofing");
    const first = await admin.db
      .from("clients")
      .update({ phone: "(217) 555-0148", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(first.data).toEqual([{ id }]);
    const second = await owner.db
      .from("clients")
      .update({ phone: "(217) 555-0199", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(second.error).toBeNull();
    expect(second.data).toEqual([]);
    const { data } = await owner.db.from("clients").select("phone").eq("id", id).single();
    expect(data).toEqual({ phone: "(217) 555-0148" });
  });

  it("takes a fact away", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Harbor Lane Bakery");
    const given = await owner.db
      .from("clients")
      .update({ phone: "555", version: 2 })
      .eq("id", id)
      .eq("version", 1);
    expect(given.error).toBeNull();
    const cleared = await owner.db
      .from("clients")
      .update({ phone: null, version: 3 })
      .eq("id", id)
      .eq("version", 2)
      .select("phone")
      .single();
    expect(cleared.error).toBeNull();
    expect(cleared.data).toEqual({ phone: null });
  });

  it("lets an account that isn't on the team change no client", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Summit Pest Control");
    const stranger = await newUser();
    const changed = await stranger.db
      .from("clients")
      .update({ phone: "555", version: 2 })
      .eq("id", id)
      .select("id");
    expect(changed.error).toBeNull();
    expect(changed.data).toEqual([]);
    const { data } = await owner.db.from("clients").select("phone").eq("id", id).single();
    expect(data).toEqual({ phone: null });
  });

  it("lets nobody name someone else as the last editor", async () => {
    const owner = await teammate("Stefan", "owner");
    const other = await teammate("Priya Nair", "admin");
    const id = await add(owner, "Riverside Roofing");
    const changed = await owner.db
      .from("clients")
      .update({ edited_by: other.id, version: 2 })
      .eq("id", id);
    expect(changed.error?.message).toMatch(/permission denied/);
  });
});

describe("a client's settings", () => {
  async function rename(by: TestUser, id: string, name: string, version: number) {
    return by.db
      .from("clients")
      .update({ name, version: version + 1 })
      .eq("id", id)
      .eq("version", version)
      .select("name, version");
  }

  it("starts every client on Eleven v4", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Riverside Roofing");
    const { data, error } = await owner.db
      .from("clients")
      .select("voice_model")
      .eq("id", id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ voice_model: "eleven_v4" });
  });

  it("lets an owner or an admin rename a client and pick its voice model", async () => {
    const owner = await teammate("Stefan", "owner");
    const admin = await teammate("Priya Nair", "admin");
    const id = await add(owner, "Riverside Roofing");

    const renamed = await rename(owner, id, "Riverside Roofing and Gutters", 1);
    expect(renamed.error).toBeNull();
    expect(renamed.data).toEqual([{ name: "Riverside Roofing and Gutters", version: 2 }]);

    const picked = await admin.db
      .from("clients")
      .update({ voice_model: "eleven_v3", version: 3 })
      .eq("id", id)
      .eq("version", 2)
      .select("voice_model, edited_by_name");
    expect(picked.error).toBeNull();
    expect(picked.data).toEqual([{ voice_model: "eleven_v3", edited_by_name: "Priya Nair" }]);
  });

  it("lets a member rename no client and pick no voice model", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(owner, "Riverside Roofing");

    const renamed = await rename(member, id, "Not theirs to rename", 1);
    expect(renamed.error?.message).toMatch(/Only an owner or admin/);
    const picked = await member.db
      .from("clients")
      .update({ voice_model: "eleven_v3", version: 2 })
      .eq("id", id)
      .eq("version", 1);
    expect(picked.error?.message).toMatch(/Only an owner or admin/);

    const { data } = await owner.db
      .from("clients")
      .select("name, voice_model, version")
      .eq("id", id)
      .single();
    expect(data).toEqual({ name: "Riverside Roofing", voice_model: "eleven_v4", version: 1 });
  });

  it("still lets a member save a client's business facts", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(owner, "Lakeview Plumbing");
    const saved = await member.db
      .from("clients")
      .update({ phone: "(217) 555-0173", version: 2 })
      .eq("id", id)
      .eq("version", 1)
      .select("phone");
    expect(saved.error).toBeNull();
    expect(saved.data).toEqual([{ phone: "(217) 555-0173" }]);
  });

  it("renames nothing once someone else has saved first", async () => {
    const owner = await teammate("Stefan", "owner");
    const admin = await teammate("Priya Nair", "admin");
    const id = await add(owner, "Summit Pest Control");
    expect((await rename(admin, id, "Summit Pest", 1)).data).toEqual([
      { name: "Summit Pest", version: 2 },
    ]);
    const late = await rename(owner, id, "Summit Pest Control Co", 1);
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);
  });

  it("lets an owner or an admin delete a client, for the whole team", async () => {
    const owner = await teammate("Stefan", "owner");
    const admin = await teammate("Priya Nair", "admin");
    const member = await teammate("Jordan Reyes", "member");
    const first = await add(member, "Harbor Lane Bakery");
    const second = await add(member, "Lakeview Plumbing");

    const byOwner = await owner.db.from("clients").delete().eq("id", first).select("id");
    expect(byOwner.error).toBeNull();
    expect(byOwner.data).toEqual([{ id: first }]);
    const byAdmin = await admin.db.from("clients").delete().eq("id", second).select("id");
    expect(byAdmin.error).toBeNull();
    expect(byAdmin.data).toEqual([{ id: second }]);

    const left = await member.db.from("clients").select("id").in("id", [first, second]);
    expect(left.error).toBeNull();
    expect(left.data).toEqual([]);
  });

  it("lets a member, or an account that isn't on the team, delete no client", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const stranger = await newUser();
    const id = await add(owner, "Riverside Roofing");

    for (const someone of [member, stranger]) {
      const deleted = await someone.db.from("clients").delete().eq("id", id).select("id");
      expect(deleted.error).toBeNull();
      expect(deleted.data).toEqual([]);
    }
    const { data } = await owner.db.from("clients").select("id").eq("id", id);
    expect(data).toEqual([{ id }]);
  });
});

describe("a client's facts marked not sure", () => {
  async function withPhone(by: TestUser, name: string): Promise<string> {
    const id = await add(by, name);
    const given = await by.db
      .from("clients")
      .update({ phone: "(217) 555-0148", version: 2 })
      .eq("id", id)
      .eq("version", 1);
    expect(given.error).toBeNull();
    return id;
  }

  it("starts every client with nothing marked not sure", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Riverside Roofing");
    const { data, error } = await owner.db.from("clients").select("doubts").eq("id", id).single();
    expect(error).toBeNull();
    expect(data).toEqual({ doubts: {} });
  });

  it("lets any teammate mark a fact not sure, and take the mark off, with the facts' version", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await withPhone(owner, "Riverside Roofing");
    const doubt = { note: "Might be the old office line", source: "2019 flyer" };

    const marked = await member.db
      .from("clients")
      .update({ doubts: { phone: doubt }, version: 3 })
      .eq("id", id)
      .eq("version", 2)
      .select("doubts, edited_by_name");
    expect(marked.error).toBeNull();
    expect(marked.data).toEqual([{ doubts: { phone: doubt }, edited_by_name: "Jordan Reyes" }]);
    const seen = await owner.db.from("clients").select("doubts").eq("id", id).single();
    expect(seen.data).toEqual({ doubts: { phone: doubt } });

    const late = await owner.db
      .from("clients")
      .update({ doubts: {}, version: 3 })
      .eq("id", id)
      .eq("version", 2)
      .select("id");
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);

    const off = await owner.db
      .from("clients")
      .update({ doubts: {}, version: 4 })
      .eq("id", id)
      .eq("version", 3)
      .select("doubts");
    expect(off.error).toBeNull();
    expect(off.data).toEqual([{ doubts: {} }]);
  });

  it("lets an account that isn't on the team mark nothing", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await withPhone(owner, "Summit Pest Control");
    const stranger = await newUser();
    const marked = await stranger.db
      .from("clients")
      .update({ doubts: { phone: { note: "", source: "" } } })
      .eq("id", id)
      .select("id");
    expect(marked.error).toBeNull();
    expect(marked.data).toEqual([]);
  });

  it("holds a mark only on a fact the client has, with a note and a source and nothing else", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await withPhone(owner, "Lakeview Plumbing");
    const doubt = { note: "", source: "" };
    for (const doubts of [
      { email: doubt },
      { voice_model: doubt },
      { phone: { note: "Old line" } },
      { phone: { note: 3, source: "" } },
      { phone: { ...doubt, by: "Stefan" } },
      { phone: { note: "x".repeat(301), source: "" } },
      { phone: "Not sure" },
      [doubt],
    ]) {
      const marked = await owner.db.from("clients").update({ doubts }).eq("id", id);
      expect(marked.error?.message, JSON.stringify(doubts)).toMatch(/check constraint/);
    }
  });

  it("takes a fact away only with its mark", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await withPhone(owner, "Harbor Lane Bakery");
    const marked = await owner.db
      .from("clients")
      .update({ doubts: { phone: { note: "", source: "" } } })
      .eq("id", id);
    expect(marked.error).toBeNull();
    const alone = await owner.db.from("clients").update({ phone: null }).eq("id", id);
    expect(alone.error?.message).toMatch(/check constraint/);
    const both = await owner.db
      .from("clients")
      .update({ phone: null, doubts: {} })
      .eq("id", id)
      .select("phone, doubts");
    expect(both.error).toBeNull();
    expect(both.data).toEqual([{ phone: null, doubts: {} }]);
  });
});
