// A reel's cover History: the picture in use at each save of the cover, kept by the database itself
// from what was saved, for that reel only. Each test acts as its own users.
import { describe, expect, it } from "vitest";

import type { Json } from "@/database.types";
import { NO_HOOK } from "@/lib/hook-layer";
import { deleteReelAndFiles } from "@/server/reels";

import { newUser, type TestUser } from "../support/database";
import { onTeam, type Role } from "../team";

async function teammate(name: string, role: Role): Promise<TestUser> {
  const user = await newUser();
  await onTeam(user.id, name, role);
  return user;
}

async function addClient(by: TestUser, name: string): Promise<string> {
  const { data, error } = await by.db.from("clients").insert({ name }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

async function startReel(by: TestUser, client: string): Promise<string> {
  const { data, error } = await by.db.rpc("start_reel", { client });
  if (error) throw new Error(error.message);
  return data;
}

/** Saves a reel's cover over the version read, as the Cover step does. */
async function saveCover(by: TestUser, reel: string, read: number, cover: NonNullable<Json>) {
  const { data, error } = await by.db
    .from("reel_steps")
    .update({ saved: cover, version: read + 1 })
    .eq("reel_id", reel)
    .eq("step", "cover")
    .eq("version", read)
    .select("version");
  if (error) throw new Error(error.message);
  return data;
}

/** A reel's History of saved covers, as a teammate reads it: the last saved first. */
async function history(by: TestUser, reel: string) {
  const { data, error } = await by.db
    .from("reel_cover_saves")
    .select("picture, crop")
    .eq("reel_id", reel)
    .order("saved_at", { ascending: false });
  if (error) throw new Error(error.message);
  return data;
}

const CENTRED = { x: 50, y: 50, zoom: 1 };

describe("a reel's cover History", () => {
  it("keeps the picture in use at each save, once each, with how it sat last", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const dale = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` };
    const truck = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d2` };

    expect(await history(member, reel)).toEqual([]);
    await saveCover(owner, reel, 1, { picture: dale, crop: CENTRED, hook: NO_HOOK });
    await saveCover(member, reel, 2, { picture: truck, crop: CENTRED, hook: NO_HOOK });
    expect(await history(member, reel)).toEqual([
      { picture: truck, crop: CENTRED },
      { picture: dale, crop: CENTRED },
    ]);

    // Dale's photo saved again, zoomed, is one entry, the last saved, as it sat then.
    const zoomed = { x: 40, y: 50, zoom: 1.4 };
    await saveCover(owner, reel, 3, { picture: dale, crop: zoomed, hook: NO_HOOK });
    expect(await history(owner, reel)).toEqual([
      { picture: dale, crop: zoomed },
      { picture: truck, crop: CENTRED },
    ]);

    // A save refused for being late keeps nothing.
    const late = await saveCover(member, reel, 2, {
      picture: { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d3` },
      crop: CENTRED,
      hook: NO_HOOK,
    });
    expect(late).toEqual([]);
    expect(await history(owner, reel)).toHaveLength(2);
  });

  it("belongs to one reel, and goes with it", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const dale = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` };
    await saveCover(owner, reel, 1, { picture: dale, crop: CENTRED, hook: NO_HOOK });

    expect(await history(owner, other)).toEqual([]);
    expect(await deleteReelAndFiles(owner.db, reel)).toBe(true);
    expect(await history(owner, reel)).toEqual([]);
  });

  it("is written by a save only: no one writes it by hand, and no one off the team reads it", async () => {
    const owner = await teammate("Stefan", "owner");
    const outsider = await newUser();
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const dale = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` };
    await saveCover(owner, reel, 1, { picture: dale, crop: CENTRED, hook: NO_HOOK });

    const added = await owner.db.from("reel_cover_saves").insert({
      reel_id: reel,
      picture: { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d2` },
      crop: CENTRED,
      saved_at: "2026-12-13T12:00:00Z",
    });
    expect(added.error).not.toBeNull();
    const changed = await owner.db
      .from("reel_cover_saves")
      .update({ crop: { x: 10, y: 10, zoom: 2 } })
      .eq("reel_id", reel)
      .select("crop");
    expect(changed.data ?? []).toEqual([]);
    const removed = await owner.db
      .from("reel_cover_saves")
      .delete()
      .eq("reel_id", reel)
      .select("crop");
    expect(removed.data ?? []).toEqual([]);
    expect(await history(owner, reel)).toEqual([{ picture: dale, crop: CENTRED }]);

    const read = await outsider.db.from("reel_cover_saves").select("picture").eq("reel_id", reel);
    expect(read.data ?? []).toEqual([]);
  });
});
