// Lettering for a reel's hook, generated or uploaded: kept for one reel only, with where it came
// from, and what Leonardo charged, which no one reads back; and the hook saved on the reel's cover,
// on or off, placed and sized inside the frame. Each test acts as its own users.
import { describe, expect, it } from "vitest";

import type { Json } from "@/database.types";
import { NO_HOOK } from "@/lib/hook-layer";
import { deleteReelAndFiles, keepHook } from "@/server/reels";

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
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).buffer;

/** Lettering generated for this reel's hook, kept as the Cover step's Generate keeps it. */
const generated = (by: TestUser, reel: string, picture: NonNullable<Json>) =>
  keepHook(
    by.db,
    reel,
    { bytes: PNG, type: "image/png" },
    {
      source: "generated",
      words: "What a roof cricket does?",
      look: "Big bold white letters",
      picture,
      generation: "2b6c1f0e-5d3a-4c7e-9f21-8a4d6e0b7c13",
      dollars: 0.053,
    },
  );

/** An image uploaded as this reel's hook's lettering. */
const uploaded = (by: TestUser, reel: string) =>
  keepHook(
    by.db,
    reel,
    { bytes: PNG, type: "image/png" },
    { source: "uploaded", name: "free-roof-check.png" },
  );

const saveCover = (by: TestUser, reel: string, read: number, cover: NonNullable<Json>) =>
  by.db
    .from("reel_steps")
    .update({ saved: cover, version: read + 1 })
    .eq("reel_id", reel)
    .eq("step", "cover")
    .eq("version", read)
    .select("saved, version");

const CENTRED = { x: 50, y: 50, zoom: 1 };

describe("lettering for a reel's hook", () => {
  it("is kept for its reel with where it came from, and read by the team", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const picture = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` };

    const look = await generated(member, reel, picture);
    const image = await uploaded(owner, reel);

    const read = await owner.db
      .from("reel_hooks")
      .select("file, source, name, words, look, picture, generation")
      .eq("reel_id", reel)
      .order("made_at");
    expect(read.data).toEqual([
      {
        file: look,
        source: "generated",
        name: null,
        words: "What a roof cricket does?",
        look: "Big bold white letters",
        picture,
        generation: "2b6c1f0e-5d3a-4c7e-9f21-8a4d6e0b7c13",
      },
      {
        file: image,
        source: "uploaded",
        name: "free-roof-check.png",
        words: null,
        look: null,
        picture: null,
        generation: null,
      },
    ]);
    const elsewhere = await owner.db.from("reel_hooks").select("file").eq("reel_id", other);
    expect(elsewhere.data).toEqual([]);
  });

  it("keeps what generated lettering cost where no one reads it back", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    await generated(owner, reel, { from: "upload", file: `${reel}/porch` });

    const cost = await owner.db.from("reel_hooks").select("cost_dollars").eq("reel_id", reel);
    expect(cost.error?.message).toMatch(/permission denied/);
  });

  it("is never another reel's, and says what it was made from or what it was called", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const file = `${reel}/00000000-0000-4000-8000-0000000000e1`;
    const listed = await owner.db.from("reel_files").insert({ file, reel_id: reel });
    expect(listed.error).toBeNull();
    const row = {
      file,
      reel_id: reel,
      source: "generated",
      words: "What a roof cricket does?",
      look: "",
      picture: { from: "upload", file: `${reel}/porch` },
      generation: "a-generation",
      cost_dollars: 0.05,
    };

    const wrongs: [Record<string, Json>, RegExp][] = [
      [{ reel_id: other }, /made_under_its_reel/],
      [{ source: "drawn" }, /a_known_source/],
      [{ words: null }, /generated_says_what_from/],
      [{ cost_dollars: null }, /generated_says_what_from/],
      [{ name: "free-roof-check.png" }, /uploaded_is_named/],
      [{ words: "  " }, /words_are_a_hook/],
      [{ look: "x".repeat(301) }, /look_fits/],
      [{ picture: { from: "drive", file: "porch" } }, /picture_is_a_picture/],
      [{ cost_dollars: -1 }, /cost_not_negative/],
      [
        {
          source: "uploaded",
          words: null,
          look: null,
          picture: null,
          generation: null,
          cost_dollars: null,
        },
        /uploaded_is_named/,
      ],
    ];
    for (const [wrong, refused] of wrongs) {
      const added = await owner.db.from("reel_hooks").insert({ ...row, ...wrong });
      expect(added.error?.message, JSON.stringify(wrong)).toMatch(refused);
    }
    const unlisted = await owner.db
      .from("reel_hooks")
      .insert({ ...row, file: `${reel}/never-kept` });
    expect(unlisted.error?.message).toMatch(/foreign key/);
  });

  it("doesn't let anyone off the team read or keep any", async () => {
    const owner = await teammate("Stefan", "owner");
    const outsider = await newUser();
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const file = await uploaded(owner, reel);

    const read = await outsider.db.from("reel_hooks").select("file").eq("reel_id", reel);
    expect(read.data).toEqual([]);
    const added = await outsider.db
      .from("reel_hooks")
      .insert({ file, reel_id: reel, source: "uploaded", name: "free-roof-check.png" });
    expect(added.error).not.toBeNull();
  });

  it("goes with its reel", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    await uploaded(owner, reel);
    await generated(owner, reel, { from: "upload", file: `${reel}/porch` });

    expect(await deleteReelAndFiles(owner.db, reel)).toBe(true);

    const hooks = await owner.db.from("reel_hooks").select("file").eq("reel_id", reel);
    expect(hooks.data).toEqual([]);
    const files = await owner.db.storage.from("reels").list(reel);
    expect(files.data).toEqual([]);
  });
});

describe("a reel's hook on its saved cover", () => {
  it("is saved on, placed and sized, with its reel's own lettering, or off", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const picture = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` };
    const look = await generated(owner, reel, picture);
    const image = await uploaded(owner, reel);
    const hook = { ...NO_HOOK, generated: look, uploaded: image, x: 50, y: 52, size: 86 };

    const saved = await saveCover(owner, reel, 1, { picture, crop: CENTRED, hook });
    expect(saved.data).toEqual([{ saved: { picture, crop: CENTRED, hook }, version: 2 }]);
    const off = await saveCover(owner, reel, 2, {
      picture,
      crop: CENTRED,
      hook: { ...hook, on: false, source: "upload" },
    });
    expect(off.data).toEqual([
      {
        saved: { picture, crop: CENTRED, hook: { ...hook, on: false, source: "upload" } },
        version: 3,
      },
    ]);
  });

  it("is refused with another reel's lettering, outside the frame, or not a hook", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const theirs = await uploaded(owner, other);
    const picture = { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` };

    for (const hook of [
      { ...NO_HOOK, uploaded: theirs },
      { ...NO_HOOK, generated: theirs },
      { ...NO_HOOK, size: 20 },
      { ...NO_HOOK, size: 101 },
      { ...NO_HOOK, x: 120 },
      { ...NO_HOOK, y: -1 },
      { ...NO_HOOK, source: "draw" },
      { ...NO_HOOK, on: "yes" },
      { ...NO_HOOK, look: "x".repeat(301) },
      { ...NO_HOOK, colour: "yellow" },
      { on: true, source: "generate", look: "", generated: null, uploaded: null, x: 50, y: 26 },
    ]) {
      const saved = await saveCover(owner, reel, 1, { picture, crop: CENTRED, hook });
      expect(saved.error?.message, JSON.stringify(hook)).toMatch(/saved_cover_is_a_cover/);
    }
  });
});
