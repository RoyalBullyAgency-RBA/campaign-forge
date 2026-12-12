// A client's Reels: each reel's row, its five steps, each saved on its own over the version read,
// with who saved it and when, and the files kept for it, which go with it. Each test acts as its
// own users.
import { describe, expect, it } from "vitest";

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

const WORDS = {
  title: "Ice dams and how to stop them",
  hook: "Icicles look pretty. Your roof disagrees.",
  caption: "Ice dams push water under your shingles. #RoofRepair",
};

/** Saves a reel's words over the version read, as the Words step does. The rows it saved. */
const saveWords = (
  by: TestUser,
  reel: string,
  read: number,
  words: Record<string, string> = WORDS,
) =>
  by.db
    .from("reel_steps")
    .update({ saved: words, version: read + 1 })
    .eq("reel_id", reel)
    .eq("step", "words")
    .eq("version", read)
    .select("saved, version, saved_at, saved_by_name");

/** The first bytes of a PNG. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("a client's reels", () => {
  it("starts a reel with its five steps, none of them saved", async () => {
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(member, "Riverside Roofing");
    const reel = await startReel(member, client);

    const steps = await member.db
      .from("reel_steps")
      .select("step, saved, version, saved_at, saved_by")
      .eq("reel_id", reel)
      .order("step");
    expect(steps.error).toBeNull();
    expect(steps.data).toEqual(
      ["words", "cover", "video", "overlay", "finish"].map((step) => ({
        step,
        saved: {},
        version: 1,
        saved_at: null,
        saved_by: null,
      })),
    );
    const read = await member.db
      .from("reels")
      .select("client_id, last_editor_name")
      .eq("id", reel)
      .single();
    expect(read.data).toEqual({ client_id: client, last_editor_name: "Jordan Reyes" });
  });

  it("saves a step's words over the version read, and refuses a save over one saved since", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);

    const first = await saveWords(member, reel, 1);
    expect(first.error).toBeNull();
    expect(first.data).toHaveLength(1);
    expect(first.data?.[0]).toMatchObject({
      saved: WORDS,
      version: 2,
      saved_by_name: "Jordan Reyes",
    });

    const late = await saveWords(owner, reel, 1, { ...WORDS, hook: "Icicles are trouble." });
    expect(late.error).toBeNull();
    expect(late.data).toEqual([]);
    const words = await owner.db
      .from("reel_steps")
      .select("saved, saved_at, saved_by_name")
      .eq("reel_id", reel)
      .eq("step", "words")
      .single();
    expect(words.data?.saved).toEqual(WORDS);
    expect(words.data?.saved_by_name).toBe("Jordan Reyes");

    // The reel was last edited when its words were saved, by whoever saved them.
    const edited = await owner.db
      .from("reels")
      .select("edited_at, last_editor_name")
      .eq("id", reel)
      .single();
    expect(edited.data).toEqual({
      edited_at: words.data?.saved_at,
      last_editor_name: "Jordan Reyes",
    });
  });

  it("keeps each step's version on its own, so saving one doesn't refuse another", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);

    expect((await saveWords(owner, reel, 1)).data).toHaveLength(1);
    const cover = await owner.db
      .from("reel_steps")
      .update({
        saved: {
          picture: { from: "profile", file: `${client}/00000000-0000-4000-8000-0000000000d1` },
          crop: { x: 50, y: 50, zoom: 1 },
          hook: NO_HOOK,
        },
        version: 2,
      })
      .eq("reel_id", reel)
      .eq("step", "cover")
      .eq("version", 1)
      .select("version");
    expect(cover.error).toBeNull();
    expect(cover.data).toEqual([{ version: 2 }]);
  });

  it("refuses words that are blank, too long or not words", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);

    for (const words of [
      { ...WORDS, title: "   " },
      { ...WORDS, hook: "x".repeat(201) },
      { title: WORDS.title, hook: WORDS.hook },
      { ...WORDS, colour: "red" },
    ]) {
      const saved = await saveWords(owner, reel, 1, words);
      expect(saved.error?.message, JSON.stringify(words)).toMatch(/saved_words_are_words/);
    }
  });

  it("doesn't let anyone off the team read, start, save or delete a reel", async () => {
    const owner = await teammate("Stefan", "owner");
    const outsider = await newUser();
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);

    const read = await outsider.db.from("reels").select("id").eq("id", reel);
    expect(read.data).toEqual([]);
    const steps = await outsider.db.from("reel_steps").select("step").eq("reel_id", reel);
    expect(steps.data).toEqual([]);
    const started = await outsider.db.rpc("start_reel", { client });
    expect(started.error?.message).toBe("Only someone on the team starts a reel.");
    expect((await saveWords(outsider, reel, 1)).data).toEqual([]);
    const deleted = await outsider.db.from("reels").delete().eq("id", reel).select("id");
    expect(deleted.data).toEqual([]);
  });

  it("deletes a reel with its steps and every file kept for it", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const keep = async (on: string, name: string) => {
      const file = `${on}/${name}`;
      const listed = await owner.db.from("reel_files").insert({ file, reel_id: on });
      expect(listed.error).toBeNull();
      const kept = await owner.db.storage
        .from("reels")
        .upload(file, PNG, { contentType: "image/png" });
      expect(kept.error).toBeNull();
      return file;
    };
    await keep(reel, "cover.png");
    await keep(reel, "hook.png");
    const stays = await keep(other, "cover.png");

    expect(await deleteReelAndFiles(member.db, reel)).toBe(true);

    const gone = await owner.db.from("reels").select("id").eq("id", reel);
    expect(gone.data).toEqual([]);
    const steps = await owner.db.from("reel_steps").select("step").eq("reel_id", reel);
    expect(steps.data).toEqual([]);
    const listed = await owner.db.from("reel_files").select("file").eq("reel_id", reel);
    expect(listed.data).toEqual([]);
    const files = await owner.db.storage.from("reels").list(reel);
    expect(files.data).toEqual([]);
    const theOther = await owner.db.storage.from("reels").download(stays);
    expect(theOther.error).toBeNull();

    expect(await deleteReelAndFiles(owner.db, reel)).toBe(false);
  });

  it("keeps only a file listed for a reel, under that reel", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);

    const unlisted = await owner.db.storage
      .from("reels")
      .upload(`${reel}/cover.png`, PNG, { contentType: "image/png" });
    expect(unlisted.error).not.toBeNull();
    const elsewhere = await owner.db
      .from("reel_files")
      .insert({ file: `${other}/cover.png`, reel_id: reel });
    expect(elsewhere.error?.message).toMatch(/kept_under_its_reel/);
  });
});
