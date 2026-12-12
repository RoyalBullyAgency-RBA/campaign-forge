// Pictures generated for a reel's cover: kept for one reel only, with what they were made from and
// what Leonardo charged, which no one reads back, and saved as the reel's cover. Each test acts as
// its own users.
import { describe, expect, it } from "vitest";

import type { Json } from "@/database.types";
import { NO_HOOK } from "@/lib/hook-layer";
import { deleteReelAndFiles, keepGenerated } from "@/server/reels";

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

const PROMPT = [
  {
    mention: {
      kind: "person",
      id: "00000000-0000-4000-8000-0000000000a1",
      name: "Dale Whitaker",
    },
  },
  { text: " stands on a ladder at the gutter." },
];

/** A picture generated for this reel, kept as the Cover step's Generate keeps one. Its file. */
const generated = (by: TestUser, reel: string, photos: string[] = []) =>
  keepGenerated(
    by.db,
    reel,
    { bytes: PNG, type: "image/png" },
    {
      prompt: PROMPT,
      model: "nano-banana-pro",
      references: photos,
      generation: "1f1ef3f8-407a-6e30-8acb-5a948176c38a",
      dollars: 0.2093,
    },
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

describe("a picture generated for a reel's cover", () => {
  it("is kept for its reel with what it was made from, and read by the team", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const photo = `${client}/00000000-0000-4000-8000-0000000000d1`;

    const file = await generated(member, reel, [photo]);

    const read = await owner.db
      .from("reel_pictures")
      .select("file, prompt, model, reference_photos, generation")
      .eq("reel_id", reel);
    expect(read.data).toEqual([
      {
        file,
        prompt: PROMPT,
        model: "nano-banana-pro",
        reference_photos: [photo],
        generation: "1f1ef3f8-407a-6e30-8acb-5a948176c38a",
      },
    ]);
    const elsewhere = await owner.db.from("reel_pictures").select("file").eq("reel_id", other);
    expect(elsewhere.data).toEqual([]);
  });

  it("keeps what it cost where no one reads it back", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    await generated(owner, reel);

    const cost = await owner.db.from("reel_pictures").select("cost_dollars").eq("reel_id", reel);
    expect(cost.error?.message).toMatch(/permission denied/);
  });

  it("is never another reel's, nor made from a prompt that isn't one or a model not offered", async () => {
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
      prompt: PROMPT,
      model: "nano-banana-pro",
      generation: "a-generation",
      cost_dollars: 0.2,
    };

    const wrongs: [Partial<Omit<typeof row, "prompt">> & { prompt?: NonNullable<Json> }, RegExp][] =
      [
        [{ reel_id: other }, /made_under_its_reel/],
        [{ prompt: "Dale on a ladder" }, /prompt_is_parts/],
        [{ prompt: [] }, /prompt_is_parts/],
        [{ model: "flux" }, /a_known_model/],
        [{ cost_dollars: -1 }, /cost_not_negative/],
      ];
    for (const [wrong, refused] of wrongs) {
      const added = await owner.db.from("reel_pictures").insert({ ...row, ...wrong });
      expect(added.error?.message, JSON.stringify(wrong)).toMatch(refused);
    }
    const unlisted = await owner.db
      .from("reel_pictures")
      .insert({ ...row, file: `${reel}/never-kept` });
    expect(unlisted.error?.message).toMatch(/foreign key/);
  });

  it("doesn't let anyone off the team read or keep one", async () => {
    const owner = await teammate("Stefan", "owner");
    const outsider = await newUser();
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const file = await generated(owner, reel);

    const read = await outsider.db.from("reel_pictures").select("file").eq("reel_id", reel);
    expect(read.data).toEqual([]);
    const added = await outsider.db.from("reel_pictures").insert({
      file,
      reel_id: reel,
      prompt: PROMPT,
      model: "gpt-image-2.6",
      generation: "a-generation",
      cost_dollars: 0,
    });
    expect(added.error).not.toBeNull();
  });

  it("is saved as its own reel's cover, and never as another's", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    const other = await startReel(owner, client);
    const file = await generated(owner, reel);
    const theirs = await generated(owner, other);

    const saved = await saveCover(owner, reel, 1, {
      picture: { from: "generated", file },
      crop: { x: 50, y: 40, zoom: 1.1 },
      hook: NO_HOOK,
    });
    expect(saved.data).toEqual([
      {
        saved: {
          picture: { from: "generated", file },
          crop: { x: 50, y: 40, zoom: 1.1 },
          hook: NO_HOOK,
        },
        version: 2,
      },
    ]);
    const wrong = await saveCover(owner, reel, 2, {
      picture: { from: "generated", file: theirs },
      crop: CENTRED,
      hook: NO_HOOK,
    });
    expect(wrong.error?.message).toMatch(/saved_cover_is_a_cover/);
  });

  it("goes with its reel", async () => {
    const owner = await teammate("Stefan", "owner");
    const client = await addClient(owner, "Riverside Roofing");
    const reel = await startReel(owner, client);
    await generated(owner, reel);

    expect(await deleteReelAndFiles(owner.db, reel)).toBe(true);

    const pictures = await owner.db.from("reel_pictures").select("file").eq("reel_id", reel);
    expect(pictures.data).toEqual([]);
    const files = await owner.db.storage.from("reels").list(reel);
    expect(files.data).toEqual([]);
  });
});
