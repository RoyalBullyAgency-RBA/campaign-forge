// Pins what the Meta media-preparation pipeline does today: the format gate,
// the 1024x1024 contain-fit JPEG derivative, EXIF orientation, derivative
// reuse, and the signed URL check. Storage and the signed URL are faked at
// fetch, behind a real Supabase client.
//
// imagescript fetches its WebAssembly codecs from deno.land when it is
// imported, so this file fakes fetch before importing it: the codecs the
// pipeline runs come from testdata/imagescript-1.2.17, the ones it never
// runs (gif, svg, font, tiff) are answered with an empty module.

import { assert, assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { Image as ImageType } from "https://deno.land/x/imagescript@1.2.17/mod.ts";

const CODEC_URL = /^https:\/\/deno\.land\/x\/imagescript@1\.2\.17\/utils\/wasm\/(\w+)\.wasm$/;
const CODECS_RUN = ["jpeg", "png", "zlib"];
const EMPTY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

/** Sets `target[key]` to `value` and returns a function that puts the original back. */
function replace<T extends object, K extends keyof T>(target: T, key: K, value: T[K]): () => void {
  const original = target[key];
  target[key] = value;
  return () => {
    target[key] = original;
  };
}

const restoreFetch = replace(globalThis, "fetch", async (input: string | URL | Request) => {
  const url = input instanceof Request ? input.url : String(input);
  const name = CODEC_URL.exec(url)?.[1];
  if (!name) throw new Error(`unexpected fetch while importing: ${url}`);
  const bytes = CODECS_RUN.includes(name)
    ? await Deno.readFile(new URL(`./testdata/imagescript-1.2.17/${name}.wasm`, import.meta.url))
    : EMPTY_WASM;
  return new Response(bytes);
});
const [{ Image }, media] = await Promise.all([
  import("https://deno.land/x/imagescript@1.2.17/mod.ts"),
  import("./prepareMetaImage.ts"),
]).finally(restoreFetch);
const { MediaPreparationError, PhaseLimitations, mintAndVerifySignedUrl, prepareMetaImage } = media;

const SUPABASE_URL = "https://project.example";

interface StorageCall {
  method: string;
  path: string;
  contentType: string | null;
  upsert: string | null;
  body: Uint8Array;
}

interface FakeStorage {
  objects: Map<string, Uint8Array>;
  calls: StorageCall[];
  uploadError?: string;
  signError?: string;
  head?: Response;
}

function storageError(message: string, status: number) {
  return Response.json({ statusCode: String(status), error: "error", message }, { status });
}

/**
 * Answers as Supabase Storage does: GET /object/<bucket>/<path> downloads,
 * POST /object/<bucket>/<path> uploads, POST /object/sign/<bucket>/<path>
 * signs; and a HEAD of the signed URL gets `storage.head`.
 */
async function answer(storage: FakeStorage, request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "HEAD") {
    storage.calls.push({ method: "HEAD", path: url.pathname + url.search, contentType: null, upsert: null, body: new Uint8Array() });
    return storage.head ?? new Response(null, { status: 200, headers: { "content-type": "image/jpeg", "content-length": "1234" } });
  }
  const objectPath = decodeURIComponent(url.pathname.replace("/storage/v1/object/", ""));
  const body = new Uint8Array(await request.arrayBuffer());
  storage.calls.push({
    method: request.method,
    path: objectPath,
    contentType: request.headers.get("content-type"),
    upsert: request.headers.get("x-upsert"),
    body,
  });
  if (request.method === "POST" && objectPath.startsWith("sign/")) {
    if (storage.signError) return storageError(storage.signError, 400);
    return Response.json({ signedURL: `/object/${objectPath}?token=signed-token` });
  }
  if (request.method === "POST") {
    if (storage.uploadError) return storageError(storage.uploadError, 400);
    storage.objects.set(objectPath, body);
    return Response.json({ Key: objectPath, Id: "object-id" });
  }
  if (request.method === "GET") {
    const object = storage.objects.get(objectPath);
    return object ? new Response(new Uint8Array(object)) : storageError("Object not found", 404);
  }
  throw new Error(`unexpected ${request.method} ${request.url}`);
}

/** Sets each variable, deleting those given as undefined, and returns a function that puts the old values back. */
function setEnv(values: Record<string, string | undefined>): () => void {
  const apply = (name: string, value: string | undefined) => {
    if (value === undefined) Deno.env.delete(name);
    else Deno.env.set(name, value);
  };
  const before = Object.keys(values).map((name) => ({ name, value: Deno.env.get(name) }));
  for (const [name, value] of Object.entries(values)) apply(name, value);
  return () => {
    for (const { name, value } of before) apply(name, value);
  };
}

async function withStorage<T>(storage: FakeStorage, run: () => Promise<T>): Promise<T> {
  const restoreEnv = setEnv({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "service-role-key" });
  const restoreFetch = replace(globalThis, "fetch", (input: string | URL | Request, init?: RequestInit) =>
    answer(storage, new Request(input, init)));
  try {
    return await run();
  } finally {
    restoreFetch();
    restoreEnv();
  }
}

function storageWith(source: Uint8Array, extra: Partial<FakeStorage> = {}): FakeStorage {
  return { objects: new Map([["campaign-images/src/photo", source]]), calls: [], ...extra };
}

const INPUT = { socialPostId: "post-1", sourceImageId: "img-1", sourceBucket: "campaign-images", sourcePath: "src/photo" };

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

const RED = 0xff0000ff;
const BLUE = 0x0000ffff;

/** A `width`x`height` image, red on its left half and blue on its right. */
function redBlue(width: number, height: number): ImageType {
  return new Image(width, height).fill((x) => (x <= width / 2 ? RED : BLUE));
}

type Colour = "white" | "red" | "blue" | "other";

function colourAt(image: ImageType, x: number, y: number): Colour {
  const at = (y * image.width + x) * 4;
  const [r, g, b] = image.bitmap.slice(at, at + 3);
  if (r > 200 && g > 200 && b > 200) return "white";
  if (r > 150 && g < 100 && b < 100) return "red";
  if (b > 150 && r < 100 && g < 100) return "blue";
  return "other";
}

interface Layout {
  left: Colour;
  right: Colour;
  top: Colour;
  bottom: Colour;
}

/** The colours near the middle of the left, right, top and bottom edges. */
function layout(image: ImageType): Layout {
  return {
    left: colourAt(image, 40, 512),
    right: colourAt(image, 984, 512),
    top: colourAt(image, 512, 40),
    bottom: colourAt(image, 512, 984),
  };
}

/** Inserts an EXIF APP1 segment holding only an Orientation tag right after a JPEG's SOI marker. */
function withOrientation(jpeg: Uint8Array, orientation: number): Uint8Array {
  const app1 = new Uint8Array([
    0xff, 0xe1, 0x00, 0x22,
    ...new TextEncoder().encode("Exif\0\0"),
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
    0x00, 0x01,
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
  ]);
  return new Uint8Array([...jpeg.slice(0, 2), ...app1, ...jpeg.slice(2)]);
}

async function prepared(storage: FakeStorage, path: string): Promise<ImageType> {
  const bytes = storage.objects.get(`social-publishing-media/${path}`);
  assert(bytes, `no object at ${path}`);
  return await Image.decode(bytes);
}

Deno.test("prepareMetaImage: a PNG becomes a 1024x1024 JPEG, contain-fit on white, stored under its source hash", async () => {
  const source = await redBlue(400, 200).encode();
  const storage = storageWith(source);
  const result = await withStorage(storage, () => prepareMetaImage(INPUT));
  const hash = await sha256Hex(source);
  const path = `posts/post-1/${hash}.jpg`;
  const stored = storage.objects.get(`social-publishing-media/${path}`);
  assert(stored);
  assertEquals(result, {
    bucket: "social-publishing-media",
    path,
    mime_type: "image/jpeg",
    width: 1024,
    height: 1024,
    byte_size: stored.byteLength,
    source_hash: hash,
    reused: false,
  });
  assertEquals(
    storage.calls.map(({ method, path, contentType, upsert }) => ({ method, path, contentType, upsert })),
    [
      { method: "GET", path: "campaign-images/src/photo", contentType: null, upsert: null },
      { method: "GET", path: `social-publishing-media/${path}`, contentType: null, upsert: null },
      { method: "POST", path: `social-publishing-media/${path}`, contentType: "image/jpeg", upsert: "true" },
    ],
  );
  const image = await prepared(storage, path);
  assertEquals([image.width, image.height], [1024, 1024]);
  assertEquals(layout(image), { left: "red", right: "blue", top: "white", bottom: "white" });
  assertEquals([colourAt(image, 200, 250), colourAt(image, 200, 260), colourAt(image, 824, 770)], ["white", "red", "white"]);
});

// imagescript's rotate(90) turns counter-clockwise, so today orientations 6 and 8
// come out turned the opposite way to what EXIF means; 2, 3, 4, 5 and 7 are right.
Deno.test("prepareMetaImage: JPEG sources are turned by their EXIF orientation", async () => {
  const jpeg = await redBlue(400, 200).encodeJPEG(95);
  const layouts: Record<number, Layout> = {};
  for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const storage = storageWith(withOrientation(jpeg, orientation));
    const result = await withStorage(storage, () => prepareMetaImage(INPUT));
    layouts[orientation] = layout(await prepared(storage, result.path));
  }
  const wide = (left: Colour, right: Colour): Layout => ({ left, right, top: "white", bottom: "white" });
  const tall = (top: Colour, bottom: Colour): Layout => ({ left: "white", right: "white", top, bottom });
  assertEquals(layouts, {
    1: wide("red", "blue"),
    2: wide("blue", "red"),
    3: wide("blue", "red"),
    4: wide("red", "blue"),
    5: tall("red", "blue"),
    6: tall("blue", "red"),
    7: tall("blue", "red"),
    8: tall("red", "blue"),
  });
});

Deno.test("prepareMetaImage: a JPEG without EXIF is left as it is", async () => {
  const storage = storageWith(await redBlue(400, 200).encodeJPEG(95));
  const result = await withStorage(storage, () => prepareMetaImage(INPUT));
  assertEquals(layout(await prepared(storage, result.path)), { left: "red", right: "blue", top: "white", bottom: "white" });
});

Deno.test("prepareMetaImage: a healthy stored derivative is reused without uploading", async () => {
  const source = await redBlue(400, 200).encode();
  const hash = await sha256Hex(source);
  const derivative = await new Image(1024, 1024).fill(BLUE).encodeJPEG(80);
  const storage = storageWith(source);
  storage.objects.set(`social-publishing-media/posts/post-1/${hash}.jpg`, derivative);
  const result = await withStorage(storage, () => prepareMetaImage(INPUT));
  assertEquals(result, {
    bucket: "social-publishing-media",
    path: `posts/post-1/${hash}.jpg`,
    mime_type: "image/jpeg",
    width: 1024,
    height: 1024,
    byte_size: derivative.byteLength,
    source_hash: hash,
    reused: true,
  });
  assertEquals(storage.calls.map((c) => c.method), ["GET", "GET"]);
});

Deno.test("prepareMetaImage: a stored derivative of the wrong size, type or content is re-encoded", async () => {
  const source = await redBlue(400, 200).encode();
  const hash = await sha256Hex(source);
  const unhealthy = [
    await new Image(512, 512).fill(BLUE).encodeJPEG(80),
    await new Image(1024, 1024).fill(BLUE).encode(),
    new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]),
    new Uint8Array(),
  ];
  for (const derivative of unhealthy) {
    const storage = storageWith(source);
    storage.objects.set(`social-publishing-media/posts/post-1/${hash}.jpg`, derivative);
    const result = await withStorage(storage, () => prepareMetaImage(INPUT));
    assertEquals(result.reused, false);
    assertEquals(storage.calls.map((c) => c.method), ["GET", "GET", "POST"]);
  }
});

async function rejection(storage: FakeStorage) {
  const error = await assertRejects(() => withStorage(storage, () => prepareMetaImage(INPUT)), MediaPreparationError);
  return { code: error.code, userMessage: error.userMessage, message: error.message };
}

// storage-js 2.12.1 rejects a failed download with the Response itself, unread,
// so the message is the Response as JSON, "{}", whatever Storage answered.
Deno.test("prepareMetaImage: a source that cannot be downloaded fails with download_failed and no reason", async () => {
  assertEquals(await rejection({ objects: new Map(), calls: [] }), {
    code: "download_failed",
    userMessage: "Could not read source image ({})",
    message: "Could not read source image ({})",
  });
});

Deno.test("prepareMetaImage: empty and oversized sources are rejected before decoding", async () => {
  assertEquals(await rejection(storageWith(new Uint8Array())), {
    code: "corrupt",
    userMessage: "Source image is empty.",
    message: "Source image is empty.",
  });
  const oversized = new Uint8Array(25 * 1024 * 1024 + 1);
  oversized.set([0xff, 0xd8, 0xff]);
  assertEquals((await rejection(storageWith(oversized))).userMessage, "Source image exceeds 25 MB.");
});

/** A RIFF/WebP header followed by a VP8X chunk whose flags byte is `flags`. */
function webp(flags: number): Uint8Array {
  return new Uint8Array([
    ...new TextEncoder().encode("RIFF"), 0x16, 0x00, 0x00, 0x00,
    ...new TextEncoder().encode("WEBP"),
    ...new TextEncoder().encode("VP8X"), 0x0a, 0x00, 0x00, 0x00,
    flags, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
}

Deno.test("prepareMetaImage: GIF, animated WebP and unknown formats are rejected by their magic bytes", async () => {
  const gif = new Uint8Array([...new TextEncoder().encode("GIF89a"), 1, 0, 1, 0, 0, 0]);
  assertEquals(await rejection(storageWith(gif)), {
    code: "unsupported_format",
    userMessage: PhaseLimitations.animatedUnsupported,
    message: PhaseLimitations.animatedUnsupported,
  });
  assertEquals(await rejection(storageWith(webp(0x02))), {
    code: "unsupported_format",
    userMessage: PhaseLimitations.animatedWebpUnsupported,
    message: PhaseLimitations.animatedWebpUnsupported,
  });
  const unknown = { code: "unsupported_format", userMessage: "Unsupported image format. Use JPEG, PNG, or WebP." };
  const bmp = new Uint8Array([0x42, 0x4d, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assertEquals(await rejection(storageWith(bmp)), { ...unknown, message: unknown.userMessage });
  assertEquals(await rejection(storageWith(new Uint8Array([0xff, 0xd8, 0xff]))), { ...unknown, message: unknown.userMessage });
});

Deno.test("prepareMetaImage: a source with good magic bytes that will not decode is corrupt", async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
  const error = await assertRejects(() => withStorage(storageWith(png), () => prepareMetaImage(INPUT)), MediaPreparationError);
  assertEquals([error.code, error.userMessage], ["corrupt", "Source image could not be decoded."]);
  assert(error.cause !== undefined);
});

Deno.test("prepareMetaImage: a failed upload fails with upload_failed", async () => {
  const storage = storageWith(await redBlue(40, 20).encode(), { uploadError: "Bucket not found" });
  assertEquals(await rejection(storage), {
    code: "upload_failed",
    userMessage: "Could not store prepared image: Bucket not found",
    message: "Could not store prepared image: Bucket not found",
  });
});

const SIGNED_URL = `${SUPABASE_URL}/storage/v1/object/sign/social-publishing-media/posts/post-1/a.jpg?token=signed-token`;

Deno.test("mintAndVerifySignedUrl: signs the object, checks it with a HEAD and returns what the HEAD saw", async () => {
  const storage: FakeStorage = { objects: new Map(), calls: [] };
  const result = await withStorage(storage, () => mintAndVerifySignedUrl("social-publishing-media", "posts/post-1/a.jpg"));
  assertEquals(result, { url: SIGNED_URL, contentType: "image/jpeg", byteSize: 1234, expiresInSec: 3600 });
  assertEquals(storage.calls.map((c) => [c.method, c.path]), [
    ["POST", "sign/social-publishing-media/posts/post-1/a.jpg"],
    ["HEAD", "/storage/v1/object/sign/social-publishing-media/posts/post-1/a.jpg?token=signed-token"],
  ]);
  assertEquals(JSON.parse(new TextDecoder().decode(storage.calls[0].body)), { expiresIn: 3600 });
});

Deno.test("mintAndVerifySignedUrl: the lifetime is kept between one minute and two hours", async () => {
  for (const [asked, kept] of [[5, 60], [600, 600], [99_999, 7_200], [90.7, 90]]) {
    const storage: FakeStorage = { objects: new Map(), calls: [] };
    const result = await withStorage(storage, () => mintAndVerifySignedUrl("b", "p.jpg", asked));
    assertEquals(result.expiresInSec, kept);
    assertEquals(JSON.parse(new TextDecoder().decode(storage.calls[0].body)), { expiresIn: kept });
  }
});

Deno.test("mintAndVerifySignedUrl: a signing error, a failed HEAD or a non-JPEG answer throws", async () => {
  const sign = (extra: Partial<FakeStorage>) =>
    withStorage({ objects: new Map(), calls: [], ...extra }, () => mintAndVerifySignedUrl("b", "p.jpg"));
  await assertRejects(() => sign({ signError: "Object not found" }), Error, "Could not sign prepared media URL: Object not found");
  await assertRejects(() => sign({ head: new Response(null, { status: 403 }) }), Error, "Signed URL HEAD returned 403");
  await assertRejects(
    () => sign({ head: new Response(null, { status: 200, headers: { "content-type": "image/png" } }) }),
    Error,
    "Signed URL returned unexpected content-type",
  );
  const noLength = await sign({ head: new Response(null, { status: 200, headers: { "content-type": "IMAGE/JPEG; q=1" } }) });
  assertEquals([noLength.contentType, noLength.byteSize], ["IMAGE/JPEG; q=1", 0]);
});
