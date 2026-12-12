// A Profile's read of its photos: a link signed for each photo but those the page says it holds a
// link to, signed as the teammate reading, so only someone who may see the photos gets one.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { sentPhotos } from "@/server/photos";

import { newUser, type TestUser } from "../support/database";
import { onTeam } from "../team";

/** The first bytes of a PNG, which is all the bucket looks at. */
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function owner(): Promise<{ by: TestUser; client: string }> {
  const by = await newUser();
  await onTeam(by.id, "Stefan", "owner");
  const { data, error } = await by.db
    .from("clients")
    .insert({ name: "Riverside Roofing" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return { by, client: data.id };
}

async function upload(by: TestUser, client: string, name: string) {
  const file = `${client}/${randomUUID()}`;
  const { error } = await by.db.storage
    .from("photos")
    .upload(file, PNG, { contentType: "image/png" });
  if (error) throw new Error(error.message);
  return { file, name };
}

describe("a read's photos", () => {
  it("signs a link for each photo but the ones the page holds, each once", async () => {
    const { by, client } = await owner();
    const front = await upload(by, client, "rivet-front.png");
    const waving = await upload(by, client, "rivet-waving.png");
    const cricket = await upload(by, client, "cricket-front.png");

    const [rivet, roof] = await sentPhotos(by.db, [[front, waving], [cricket]], [waving.file]);

    expect(rivet?.map((photo) => photo.url === null)).toEqual([false, true]);
    expect(roof?.map((photo) => photo.url === null)).toEqual([false]);
    const link = rivet?.[0]?.url ?? "";
    expect(new URL(link).pathname).toContain(`/storage/v1/object/sign/photos/${front.file}`);
    const download = await fetch(link);
    expect(download.status).toBe(200);
    expect(Buffer.from(await download.arrayBuffer())).toEqual(PNG);
  });

  it("signs nothing when the page holds every photo's link", async () => {
    const { by, client } = await owner();
    const front = await upload(by, client, "rivet-front.png");

    const [rivet] = await sentPhotos(by.db, [[front]], [front.file]);

    expect(rivet).toEqual([{ ...front, url: null }]);
  });

  it("gives someone not on the team no link to a teammate's photos", async () => {
    const { by, client } = await owner();
    const front = await upload(by, client, "rivet-front.png");
    const stranger = await newUser();

    await expect(sentPhotos(stranger.db, [[front]], [])).rejects.toThrow();
    const listed = await stranger.db.storage.from("photos").list(client);
    expect(listed.data ?? []).toEqual([]);
    const downloaded = await stranger.db.storage.from("photos").download(front.file);
    expect(downloaded.data).toBeNull();
  });
});
