// Who can read and change a row of the team, each acting as their own user.
import { describe, expect, it } from "vitest";

import { newUser, type TestUser } from "../support/database";
import { onTeam, type Role } from "../team";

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

async function teammate(name: string, role: Role): Promise<TestUser> {
  const user = await newUser();
  await onTeam(user.id, name, role);
  return user;
}

describe("team", () => {
  it("shows an owner or an admin everyone on the team, with their email", async () => {
    const owner = await teammate("Stefan", "owner");
    const admin = await teammate("Priya", "admin");
    const member = await teammate("Jordan", "member");
    const mine = [owner.id, admin.id, member.id];
    for (const asker of [owner, admin]) {
      const { data, error } = await asker.db
        .rpc("team")
        .in("user_id", mine)
        .order("name")
        .select("name, email, role, version");
      expect(error).toBeNull();
      expect(data).toEqual([
        { name: "Jordan", email: member.email, role: "member", version: 1 },
        { name: "Priya", email: admin.email, role: "admin", version: 1 },
        { name: "Stefan", email: owner.email, role: "owner", version: 1 },
      ]);
    }
  });

  it("refuses a member, and an account that isn't on the team", async () => {
    const member = await teammate("Jordan", "member");
    const stranger = await newUser();
    for (const asker of [member, stranger]) {
      const { error } = await asker.db.rpc("team");
      expect(error?.message).toBe("Only an owner or admin sees the team.");
    }
  });
});

describe("set_role", () => {
  const roleOf = async (user: TestUser) => {
    const { data } = await user.db.from("teammates").select("role, version").eq("user_id", user.id);
    return data;
  };

  it("lets an owner make anyone else an owner, an admin or a member, once for the version read", async () => {
    const owner = await teammate("Stefan", "owner");
    const priya = await teammate("Priya", "admin");
    const set = (role: Role, version: number) =>
      owner.db.rpc("set_role", { teammate: priya.id, new_role: role, read_version: version });
    expect(await set("member", 1)).toMatchObject({ error: null, data: true });
    expect(await roleOf(priya)).toEqual([{ role: "member", version: 2 }]);
    expect(await set("owner", 1)).toMatchObject({ error: null, data: false });
    expect(await set("owner", 2)).toMatchObject({ error: null, data: true });
    expect(await roleOf(priya)).toEqual([{ role: "owner", version: 3 }]);
  });

  it("lets an admin move someone between admin and member, but not make or change an owner", async () => {
    const admin = await teammate("Stefan", "admin");
    const jordan = await teammate("Jordan", "member");
    const owner = await teammate("Priya", "owner");
    const set = (who: TestUser, role: Role) =>
      admin.db.rpc("set_role", { teammate: who.id, new_role: role, read_version: 1 });
    expect(await set(jordan, "admin")).toMatchObject({ error: null, data: true });
    expect((await set(jordan, "owner")).error?.message).toBe(
      "Only an owner makes or changes an owner.",
    );
    expect((await set(owner, "member")).error?.message).toBe(
      "Only an owner makes or changes an owner.",
    );
    expect(await roleOf(owner)).toEqual([{ role: "owner", version: 1 }]);
  });

  it("doesn't let anyone change their own role", async () => {
    const owner = await teammate("Stefan", "owner");
    const { error } = await owner.db.rpc("set_role", {
      teammate: owner.id,
      new_role: "member",
      read_version: 1,
    });
    expect(error?.message).toBe("Nobody changes their own role.");
  });

  it("doesn't let a member change a role", async () => {
    const member = await teammate("Jordan", "member");
    const other = await teammate("Sam", "member");
    const { error } = await member.db.rpc("set_role", {
      teammate: other.id,
      new_role: "admin",
      read_version: 1,
    });
    expect(error?.message).toBe("Only an owner or admin changes a role.");
  });
});

describe("remove_teammate", () => {
  const onTheTeam = async (asker: TestUser, user: TestUser) => {
    const { data } = await asker.db.rpc("team").eq("user_id", user.id).select("user_id");
    return (data ?? []).length === 1;
  };

  it("lets an owner remove anyone else, an owner too", async () => {
    const owner = await teammate("Stefan", "owner");
    const other = await teammate("Priya", "owner");
    expect(await owner.db.rpc("remove_teammate", { teammate: other.id })).toMatchObject({
      error: null,
      data: true,
    });
    expect(await onTheTeam(owner, other)).toBe(false);
    // The removed account is no longer on the team: it reads no row of its own.
    expect((await other.db.from("teammates").select("user_id")).data).toEqual([]);
    expect(await owner.db.rpc("remove_teammate", { teammate: other.id })).toMatchObject({
      error: null,
      data: false,
    });
  });

  it("lets an admin remove an admin or a member, and no owner", async () => {
    const admin = await teammate("Stefan", "admin");
    const member = await teammate("Jordan", "member");
    const owner = await teammate("Priya", "owner");
    expect((await admin.db.rpc("remove_teammate", { teammate: member.id })).data).toBe(true);
    const refused = await admin.db.rpc("remove_teammate", { teammate: owner.id });
    expect(refused.error?.message).toBe("Only an owner removes an owner.");
    expect(await onTheTeam(admin, owner)).toBe(true);
  });

  it("doesn't let anyone remove themselves, or a member remove anyone", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan", "member");
    const self = await owner.db.rpc("remove_teammate", { teammate: owner.id });
    expect(self.error?.message).toBe("Nobody removes themselves.");
    const byMember = await member.db.rpc("remove_teammate", { teammate: owner.id });
    expect(byMember.error?.message).toBe("Only an owner or admin removes a teammate.");
  });
});
