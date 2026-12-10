// A client's Brand: its logos' files in the logos bucket, which logo is for light backgrounds and
// which for dark, and its colours with their roles. Each test acts as its own users.
import { randomUUID } from "node:crypto";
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

/** The first bytes of a PNG, which is all the bucket looks at. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Puts a logo's file under this client, as a save does, and says where it is. */
async function upload(by: TestUser, client: string): Promise<string> {
  const file = `${client}/${randomUUID()}`;
  const { error } = await by.db.storage
    .from("logos")
    .upload(file, PNG, { contentType: "image/png" });
  if (error) throw new Error(error.message);
  return file;
}

async function version(by: TestUser, id: string): Promise<number> {
  const { data, error } = await by.db.from("clients").select("version").eq("id", id).single();
  if (error) throw new Error(error.message);
  return data.version;
}

describe("a client's brand", () => {
  it("lets a member keep a light and a dark logo and colours with their roles", async () => {
    const owner = await teammate("Stefan", "owner");
    const member = await teammate("Jordan Reyes", "member");
    const id = await add(owner, "Lakeview Plumbing");
    const light = await upload(member, id);
    const dark = await upload(member, id);

    const saved = await member.db
      .from("clients")
      .update({
        logo_light_file: light,
        logo_light_name: "lakeview-logo-light.png",
        logo_dark_file: dark,
        logo_dark_name: "lakeview-logo-dark.png",
        colours: [
          { hex: "#0E7490", role: "Main" },
          { hex: "#F97316", role: "Accent" },
        ],
        version: 2,
      })
      .eq("id", id)
      .eq("version", 1)
      .select("id");
    expect(saved.error).toBeNull();
    expect(saved.data).toHaveLength(1);

    const read = await owner.db
      .from("clients")
      .select("logo_light_name, logo_dark_name, colours, edited_by_name")
      .eq("id", id)
      .single();
    expect(read.error).toBeNull();
    expect(read.data).toEqual({
      logo_light_name: "lakeview-logo-light.png",
      logo_dark_name: "lakeview-logo-dark.png",
      colours: [
        { hex: "#0E7490", role: "Main" },
        { hex: "#F97316", role: "Accent" },
      ],
      edited_by_name: "Jordan Reyes",
    });

    const signed = await owner.db.storage.from("logos").createSignedUrl(light, 60);
    expect(signed.error).toBeNull();
    const removed = await owner.db.storage.from("logos").remove([dark]);
    expect(removed.error).toBeNull();
    expect(removed.data).toHaveLength(1);
  });

  it("refuses a colour that isn't #RRGGBB, and one without a role", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Lakeview Plumbing");
    for (const colour of [
      { hex: "teal", role: "Main" },
      { hex: "#0e7490", role: "Main" },
      { hex: "#0E7490", role: "  " },
      { hex: "#0E7490" },
    ]) {
      const saved = await owner.db
        .from("clients")
        .update({ colours: [colour] })
        .eq("id", id)
        .select("id");
      expect(saved.error?.message, JSON.stringify(colour)).toMatch(/colours_have_roles/);
    }
    expect(await version(owner, id)).toBe(1);
  });

  it("keeps a logo only with its name, and only from its own client's files", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Lakeview Plumbing");
    const other = await add(owner, "Summit Pest Control");
    const theirs = await upload(owner, other);

    const nameless = await owner.db
      .from("clients")
      .update({ logo_light_file: await upload(owner, id) })
      .eq("id", id)
      .select("id");
    expect(nameless.error?.message).toMatch(/logo_light_is_whole/);

    const borrowed = await owner.db
      .from("clients")
      .update({ logo_dark_file: theirs, logo_dark_name: "summit.png" })
      .eq("id", id)
      .select("id");
    expect(borrowed.error?.message).toMatch(/logos_are_the_clients_own/);
  });

  it("keeps a logo file only under a client, and only one that's an image", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Lakeview Plumbing");

    const nowhere = await owner.db.storage
      .from("logos")
      .upload(`${randomUUID()}/${randomUUID()}`, PNG, { contentType: "image/png" });
    expect(nowhere.error).not.toBeNull();

    const pdf = await owner.db.storage
      .from("logos")
      .upload(`${id}/${randomUUID()}`, Buffer.from("%PDF-1.7"), {
        contentType: "application/pdf",
      });
    expect(pdf.error).not.toBeNull();
  });

  it("keeps an account that isn't on the team from a client's logos", async () => {
    const owner = await teammate("Stefan", "owner");
    const id = await add(owner, "Lakeview Plumbing");
    const file = await upload(owner, id);
    const stranger = await newUser();

    const signed = await stranger.db.storage.from("logos").createSignedUrl(file, 60);
    expect(signed.error).not.toBeNull();

    const added = await stranger.db.storage
      .from("logos")
      .upload(`${id}/${randomUUID()}`, PNG, { contentType: "image/png" });
    expect(added.error).not.toBeNull();

    const removed = await stranger.db.storage.from("logos").remove([file]);
    expect(removed.data ?? []).toEqual([]);
    const still = await owner.db.storage.from("logos").createSignedUrl(file, 60);
    expect(still.error).toBeNull();
  });
});
