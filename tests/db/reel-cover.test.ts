// A reel's cover picture: images uploaded for one reel only, and the Cover step saved with a
// Profile photo or this reel's own upload, and how it sits in the frame. Each test acts as its own
// users.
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

/** The first bytes of a PNG. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Uploads an image for a reel as the Cover step does: listed, kept, then one of its uploads. */
async function upload(by: TestUser, reel: string, id: string, name: string): Promise<string> {
  const file = `${reel}/${id}`;
  const listed = await by.db.from("reel_files").insert({ file, reel_id: reel });
  if (listed.error) throw new Error(listed.error.message);
  const kept = await by.db.storage.from("reels").upload(file, PNG, { contentType: "image/png" });
  if (kept.error) throw new Error(kept.error.message);
  const added = await by.db.from("reel_uploads").insert({ file, reel_id: reel, name });
  if (added.error) throw new Error(added.error.message);
  return file;
}

/** Saves a reel's cover over the version read, as the Cover step does. The rows it saved. */
const saveCover = (by: TestUser, reel: string, read: number, cover: NonNullable<Json>) =>
  by.db
    .from("reel_steps")
    .update({ saved: cover, version: read + 1 })
    .eq("reel_id", reel)
    .eq("step", "cover")
    .eq("version", read)
    .select("saved, version, saved_at, saved_by_name");

const CENTRED = { x: 50, y: 50, zoom: 1 };

describe("a reel's cover picture", () => {
  it("lists an image uploaded for a reel on that reel only", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);

    const file = await upload(member, reel, "porch-at-dusk", "porch-at-dusk.png");

    const mine = await owner.db.from("reel_uploads").select("file, name").eq("reel_id", reel);
    expect(mine.data).toEqual([{ file, name: "porch-at-dusk.png" }]);
    const theirs = await owner.db.from("reel_uploads").select("file").eq("reel_id", other);
    expect(theirs.data).toEqual([]);

    // Another reel's file is never one of this reel's uploads, and a file not kept for a reel is
    // never an upload at all.
    const elsewhere = await member.db
      .from("reel_uploads")
      .insert({ file, reel_id: other, name: "porch-at-dusk.png" });
    expect(elsewhere.error?.message).toMatch(/uploaded_under_its_reel/);
    const unlisted = await member.db
      .from("reel_uploads")
      .insert({ file: `${reel}/never-kept`, reel_id: reel, name: "never-kept.png" });
    expect(unlisted.error?.message).toMatch(/foreign key/);
  });

  it("saves a cover with a Profile photo or this reel's own upload, over the version read", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const photo = `${client}/00000000-0000-4000-8000-0000000000d1`;

    const first = await saveCover(member, reel, 1, {
      picture: { from: "profile", file: photo },
      crop: { x: 20, y: 50, zoom: 1.3 },
      hook: NO_HOOK,
    });
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject([
      {
        saved: {
          picture: { from: "profile", file: photo },
          crop: { x: 20, y: 50, zoom: 1.3 },
          hook: NO_HOOK,
        },
        version: 2,
        saved_by_name: "Jordan Reyes",
      },
    ]);

    const file = await upload(owner, reel, "porch-at-dusk", "porch-at-dusk.png");
    const second = await saveCover(owner, reel, 2, {
      picture: { from: "upload", file },
      crop: CENTRED,
      hook: NO_HOOK,
    });
    expect(second.data).toMatchObject([{ version: 3, saved_by_name: "Stefan" }]);

    // A save over the version someone else already saved over changes nothing.
    const late = await saveCover(member, reel, 2, {
      picture: { from: "profile", file: photo },
      crop: CENTRED,
      hook: NO_HOOK,
    });
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);
  });

  it("refuses a cover that uses another reel's upload, or sits outside the frame", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const theirs = await upload(owner, other, "hail-on-the-deck", "hail-on-the-deck.png");
    const photo = `${client}/00000000-0000-4000-8000-0000000000d1`;
    const picture = { from: "profile", file: photo };

    for (const cover of [
      { picture: { from: "upload", file: theirs }, crop: CENTRED, hook: NO_HOOK },
      { picture: { from: "drive", file: photo }, crop: CENTRED, hook: NO_HOOK },
      { picture: { from: "profile", file: "dale-front.png" }, crop: CENTRED, hook: NO_HOOK },
      { picture, crop: { x: 50, y: 50, zoom: 0.5 }, hook: NO_HOOK },
      { picture, crop: { x: 120, y: 50, zoom: 1 }, hook: NO_HOOK },
      { picture, crop: { x: 50, y: 50 }, hook: NO_HOOK },
      { picture, hook: NO_HOOK },
      { picture, crop: CENTRED, hook: "on" },
      { picture, crop: CENTRED },
    ]) {
      const saved = await saveCover(owner, reel, 1, cover);
      expect(saved.error?.message, JSON.stringify(cover)).toMatch(/saved_cover_is_a_cover/);
    }
  });

  it("doesn't let anyone off the team read or add a reel's uploads", async () => {
    const owner = await teammate("Stefan", "owner");
    const outsider = await newUser();
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const file = await upload(owner, reel, "porch-at-dusk", "porch-at-dusk.png");

    const read = await outsider.db.from("reel_uploads").select("file").eq("reel_id", reel);
    expect(read.data).toEqual([]);
    const added = await outsider.db
      .from("reel_uploads")
      .insert({ file, reel_id: reel, name: "porch-at-dusk.png" });
    expect(added.error).not.toBeNull();
  });

  it("deletes a reel's uploads with it", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    await upload(owner, reel, "porch-at-dusk", "porch-at-dusk.png");

    expect(await deleteReelAndFiles(owner.db, reel)).toBe(true);

    const uploads = await owner.db.from("reel_uploads").select("file").eq("reel_id", reel);
    expect(uploads.data).toEqual([]);
    const files = await owner.db.storage.from("reels").list(reel);
    expect(files.data).toEqual([]);
  });
});
