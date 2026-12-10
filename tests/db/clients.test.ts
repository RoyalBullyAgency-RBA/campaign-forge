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
