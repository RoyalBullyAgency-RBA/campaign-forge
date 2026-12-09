// Who can read and change a row of the team, each acting as their own user.
import { describe, expect, it } from "vitest";

import { newUser } from "../support/database";
import { onTeam } from "../team";

describe("teammates", () => {
  it("lets a teammate read their own row", async () => {
    const me = await newUser();
    await onTeam(me.id, "Stefan", "owner");
    const { data, error } = await me.db
      .from("teammates")
      .select("name, role, version")
      .eq("user_id", me.id);
    expect(error).toBeNull();
    expect(data).toEqual([{ name: "Stefan", role: "owner", version: 1 }]);
  });

  it("shows an account that isn't on the team no row at all", async () => {
    const stranger = await newUser();
    const teammate = await newUser();
    await onTeam(teammate.id, "Priya", "admin");
    const { data, error } = await stranger.db.from("teammates").select("user_id");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("lets a teammate change their own name, once for the version they read", async () => {
    const me = await newUser();
    await onTeam(me.id, "Stefan", "member");
    const saved = await me.db
      .from("teammates")
      .update({ name: "Stefan Marsh", version: 2 })
      .eq("user_id", me.id)
      .eq("version", 1)
      .select("name, version");
    expect(saved.error).toBeNull();
    expect(saved.data).toEqual([{ name: "Stefan Marsh", version: 2 }]);

    const late = await me.db
      .from("teammates")
      .update({ name: "Someone else", version: 2 })
      .eq("user_id", me.id)
      .eq("version", 1)
      .select("name");
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);
  });

  it("doesn't let a teammate change their own role", async () => {
    const me = await newUser();
    await onTeam(me.id, "Jordan", "member");
    const { error } = await me.db
      .from("teammates")
      .update({ role: "owner", version: 2 })
      .eq("user_id", me.id)
      .eq("version", 1);
    expect(error?.message).toMatch(/permission denied/);
  });

  it("doesn't let a teammate change anyone else's name", async () => {
    const me = await newUser();
    const other = await newUser();
    await onTeam(me.id, "Stefan", "owner");
    await onTeam(other.id, "Priya", "admin");
    const { data, error } = await me.db
      .from("teammates")
      .update({ name: "Not Priya", version: 2 })
      .eq("user_id", other.id)
      .eq("version", 1)
      .select("name");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("doesn't let anyone add themselves to the team", async () => {
    const stranger = await newUser();
    const { error } = await stranger.db
      .from("teammates")
      .insert({ user_id: stranger.id, name: "Stranger", role: "owner" });
    expect(error?.message).toMatch(/permission denied/);
  });
});
