// Meta media-preparation pipeline.
//
// Responsibilities:
//  - Fetch source bytes from Supabase Storage using the service role.
//  - Verify magic bytes and reject animated/corrupt/oversized/unsupported inputs.
//  - Decode JPEG, PNG, and WebP sources with pinned Deno/WASM decoders.
//  - Apply full EXIF orientation (1..8, including mirrored variants).
//  - Contain-fit to a 1024x1024 sRGB baseline JPEG derivative (composition
//    preserved, no stretching), enforce final dimensions/MIME/size.
//  - Persist a deterministic derivative keyed by SHA-256 of the source, and
//    verify a reused derivative's real bytes/MIME/size before trusting it.
//  - Keep source originals unchanged; store only bucket/path/metadata.
//
// Verified runtime compatibility:
//   - imagescript@1.2.17 — pure TypeScript + Wasm shims, runs in Supabase Edge
//     (Deno). Used for PNG/JPEG decode, resize/composite, and JPEG encode.
//   - @jsquash/webp@1.4.0 (via npm:) — libwebp compiled to WASM, decode-only
//     here. Pinned. Encoding stays JPEG-only via imagescript for baseline sRGB.
//
// Nothing in this module logs signed URLs, tokens, or bytes.

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { Image } from "https://deno.land/x/imagescript@1.2.17/mod.ts";
import decodeWebp from "https://esm.sh/@jsquash/webp@1.4.0/decode.js?bundle";

export const PREPARED_BUCKET = "social-publishing-media";
export const TARGET_SIZE = 1024;
export const MAX_OUTPUT_BYTES = 6 * 1024 * 1024; // Well under Meta's 8 MB cap.
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
export const OUTPUT_MIME = "image/jpeg";
export const DEFAULT_SIGNED_URL_TTL_SEC = 60 * 60; // 1h — enough for IG container processing.
export const MAX_SIGNED_URL_TTL_SEC = 2 * 60 * 60; // Hard cap so callers can't accidentally over-expose.
export const DEFAULT_RETENTION_DAYS = 30;

export interface PreparedMedia {
  bucket: string;
  path: string;
  mime_type: string;
  width: number;
  height: number;
  byte_size: number;
  source_hash: string;
  reused: boolean;
}

export interface PrepareInput {
  socialPostId: string;
  sourceImageId: string;
  sourceBucket: string;
  sourcePath: string;
}

export class MediaPreparationError extends Error {
  code:
    | "unsupported_format"
    | "corrupt"
    | "too_large"
    | "encode_failed"
    | "download_failed"
    | "upload_failed"
    | "runtime_limit";
  userMessage: string;
  constructor(code: MediaPreparationError["code"], userMessage: string, cause?: unknown) {
    super(userMessage);
    this.code = code;
    this.userMessage = userMessage;
    if (cause) (this as any).cause = cause;
  }
}

// User-visible reason strings (stable, testable).
export const PhaseLimitations = {
  animatedUnsupported:
    "Animated images are not supported for Instagram/Facebook single-image posts.",
  animatedWebpUnsupported:
    "Animated WebP is not supported. Regenerate the image as a static PNG, JPEG, or WebP.",
};

type ImageKind = "jpeg" | "png" | "webp" | "gif" | "unknown";

function detectMagic(bytes: Uint8Array): ImageKind {
  if (bytes.length < 12) return "unknown";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "webp";
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "gif";
  return "unknown";
}

// RIFF/WebP animation flag: VP8X chunk's first payload byte, bit 1 (0x02).
function isAnimatedWebp(bytes: Uint8Array): boolean {
  // Chunks start at offset 12. Look for "VP8X".
  let off = 12;
  while (off + 8 <= bytes.length) {
    const tag = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    const size = bytes[off + 4] | (bytes[off + 5] << 8) | (bytes[off + 6] << 16) | (bytes[off + 7] << 24);
    if (tag === "VP8X") {
      if (off + 8 >= bytes.length) return false;
      return (bytes[off + 8] & 0x02) !== 0; // Animation bit.
    }
    // Chunks are padded to even size.
    off += 8 + size + (size & 1);
  }
  return false;
}

function toArrayBufferView(u8: Uint8Array): Uint8Array<ArrayBuffer> {
  const ab = new ArrayBuffer(u8.byteLength);
  const view = new Uint8Array(ab);
  view.set(u8);
  return view;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", toArrayBufferView(bytes));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Read JPEG EXIF Orientation tag (0x0112). Returns 1..8, or 1 if absent.
 */
function readJpegOrientation(bytes: Uint8Array): number {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) return 1;
    const marker = bytes[i + 1];
    i += 2;
    if (marker === 0xda || marker === 0xd9) return 1;
    const segLen = (bytes[i] << 8) | bytes[i + 1];
    if (marker === 0xe1) {
      const exifHeader = "Exif\0\0";
      let match = true;
      for (let k = 0; k < 6; k++) {
        if (bytes[i + 2 + k] !== exifHeader.charCodeAt(k)) { match = false; break; }
      }
      if (match) {
        const tiff = i + 8;
        const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
        const u16 = (off: number) => little
          ? bytes[off] | (bytes[off + 1] << 8)
          : (bytes[off] << 8) | bytes[off + 1];
        const u32 = (off: number) => little
          ? bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16) | (bytes[off + 3] << 24)
          : (bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3];
        const ifd0 = tiff + u32(tiff + 4);
        const entries = u16(ifd0);
        for (let e = 0; e < entries; e++) {
          const entry = ifd0 + 2 + e * 12;
          const tag = u16(entry);
          if (tag === 0x0112) return u16(entry + 8) || 1;
        }
      }
    }
    i += segLen;
  }
  return 1;
}

/**
 * Horizontal-flip an imagescript Image in place by swapping RGBA columns.
 * imagescript stores `bitmap` as row-major RGBA Uint8Array.
 */
function flipHorizontal(img: Image): Image {
  const w = img.width, h = img.height;
  const bm = img.bitmap;
  const tmp = new Uint8Array(4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < (w >> 1); x++) {
      const a = (y * w + x) * 4;
      const b = (y * w + (w - 1 - x)) * 4;
      tmp[0] = bm[a]; tmp[1] = bm[a + 1]; tmp[2] = bm[a + 2]; tmp[3] = bm[a + 3];
      bm[a] = bm[b]; bm[a + 1] = bm[b + 1]; bm[a + 2] = bm[b + 2]; bm[a + 3] = bm[b + 3];
      bm[b] = tmp[0]; bm[b + 1] = tmp[1]; bm[b + 2] = tmp[2]; bm[b + 3] = tmp[3];
    }
  }
  return img;
}

/**
 * Apply the full EXIF orientation matrix (values 1..8).
 * Mirrored variants (2/4/5/7) combine a horizontal flip with a rotation.
 */
function applyOrientation(img: Image, orientation: number): Image {
  switch (orientation) {
    case 1: return img;
    case 2: return flipHorizontal(img);
    case 3: img.rotate(180); return img;
    case 4: flipHorizontal(img); img.rotate(180); return img;
    case 5: flipHorizontal(img); img.rotate(90); return img;
    case 6: img.rotate(90); return img;
    case 7: flipHorizontal(img); img.rotate(270); return img;
    case 8: img.rotate(270); return img;
    default: return img;
  }
}

function fitSquare(img: Image, target = TARGET_SIZE): Image {
  const scale = Math.min(target / img.width, target / img.height);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  img.resize(w, h);
  const canvas = new Image(target, target).fill(0xffffffff); // opaque white
  const x = Math.floor((target - w) / 2);
  const y = Math.floor((target - h) / 2);
  canvas.composite(img, x, y);
  return canvas;
}

async function encodeJpeg(img: Image, initialQuality = 88): Promise<Uint8Array> {
  let quality = initialQuality;
  for (let attempt = 0; attempt < 4; attempt++) {
    const bytes = await img.encodeJPEG(quality);
    if (bytes.byteLength <= MAX_OUTPUT_BYTES) return bytes;
    quality -= 10;
    if (quality < 55) break;
  }
  const last = await img.encodeJPEG(55);
  if (last.byteLength > MAX_OUTPUT_BYTES) {
    throw new MediaPreparationError(
      "too_large",
      `Prepared image exceeds ${Math.round(MAX_OUTPUT_BYTES / 1024 / 1024)} MB after compression.`,
    );
  }
  return last;
}

async function decodeSource(kind: ImageKind, source: Uint8Array): Promise<Image> {
  if (kind === "jpeg" || kind === "png") {
    return (await Image.decode(source)) as Image;
  }
  if (kind === "webp") {
    // @jsquash/webp returns { data: Uint8ClampedArray (RGBA), width, height }
    const decoded = await decodeWebp(toArrayBufferView(source).buffer);
    if (!decoded || !decoded.width || !decoded.height) {
      throw new MediaPreparationError("corrupt", "WebP source could not be decoded.");
    }
    const img = new Image(decoded.width, decoded.height);
    img.bitmap.set(new Uint8Array(decoded.data.buffer, decoded.data.byteOffset, decoded.data.byteLength));
    return img;
  }
  throw new MediaPreparationError("unsupported_format", "Unsupported image format.");
}

/**
 * Verify a previously-uploaded derivative really is a healthy 1024×1024 JPEG
 * of the expected size before we let the publisher reuse it. Callers must
 * treat a null result as "re-encode".
 */
async function verifyDerivative(
  admin: any,
  path: string,
): Promise<{ byte_size: number } | null> {
  const { data: blob, error } = await admin.storage.from(PREPARED_BUCKET).download(path);
  if (error || !blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_OUTPUT_BYTES) return null;
  if (detectMagic(bytes) !== "jpeg") return null;
  // Cheap dimension sanity check: decode header only would be ideal, but a
  // full decode is acceptable for the tiny 1024² derivative and guarantees
  // the file isn't truncated.
  try {
    const decoded = (await Image.decode(bytes)) as Image;
    if (decoded.width !== TARGET_SIZE || decoded.height !== TARGET_SIZE) return null;
  } catch {
    return null;
  }
  return { byte_size: bytes.byteLength };
}

export async function prepareMetaImage(input: PrepareInput): Promise<PreparedMedia> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1) Download source bytes with service credentials.
  const { data: blob, error: dlErr } = await admin.storage
    .from(input.sourceBucket)
    .download(input.sourcePath);
  if (dlErr || !blob) {
    throw new MediaPreparationError(
      "download_failed",
      `Could not read source image (${dlErr?.message ?? "unknown"})`,
    );
  }
  const source = new Uint8Array(await blob.arrayBuffer());
  if (source.byteLength === 0) {
    throw new MediaPreparationError("corrupt", "Source image is empty.");
  }
  if (source.byteLength > MAX_INPUT_BYTES) {
    throw new MediaPreparationError(
      "too_large",
      `Source image exceeds ${Math.round(MAX_INPUT_BYTES / 1024 / 1024)} MB.`,
    );
  }

  // 2) Magic-byte + format gate. Never trust file extension or stored MIME.
  const kind = detectMagic(source);
  if (kind === "gif") {
    throw new MediaPreparationError("unsupported_format", PhaseLimitations.animatedUnsupported);
  }
  if (kind === "webp" && isAnimatedWebp(source)) {
    throw new MediaPreparationError("unsupported_format", PhaseLimitations.animatedWebpUnsupported);
  }
  if (kind !== "jpeg" && kind !== "png" && kind !== "webp") {
    throw new MediaPreparationError("unsupported_format", "Unsupported image format. Use JPEG, PNG, or WebP.");
  }

  const source_hash = await sha256Hex(source);
  const path = `posts/${input.socialPostId}/${source_hash}.jpg`;

  // 3) Deterministic reuse — verify the existing derivative before trusting.
  const verified = await verifyDerivative(admin, path);
  if (verified) {
    return {
      bucket: PREPARED_BUCKET,
      path,
      mime_type: OUTPUT_MIME,
      width: TARGET_SIZE,
      height: TARGET_SIZE,
      byte_size: verified.byte_size,
      source_hash,
      reused: true,
    };
  }

  // 4) Decode → orient → contain-fit → JPEG encode.
  let decoded: Image;
  try {
    decoded = await decodeSource(kind, source);
  } catch (err) {
    if (err instanceof MediaPreparationError) throw err;
    throw new MediaPreparationError("corrupt", "Source image could not be decoded.", err);
  }
  if (kind === "jpeg") {
    decoded = applyOrientation(decoded, readJpegOrientation(source));
  }

  const squared = fitSquare(decoded, TARGET_SIZE);
  const outBytes = await encodeJpeg(squared);

  // 5) Verify encoder output.
  if (detectMagic(outBytes) !== "jpeg") {
    throw new MediaPreparationError("encode_failed", "Encoder did not produce a JPEG.");
  }
  if (squared.width !== TARGET_SIZE || squared.height !== TARGET_SIZE) {
    throw new MediaPreparationError("encode_failed", "Prepared image has unexpected dimensions.");
  }

  // 6) Upload with upsert on deterministic path. Inspect the error.
  const { error: upErr } = await admin.storage
    .from(PREPARED_BUCKET)
    .upload(path, outBytes, { contentType: OUTPUT_MIME, upsert: true });
  if (upErr) {
    throw new MediaPreparationError("upload_failed", `Could not store prepared image: ${upErr.message}`);
  }

  return {
    bucket: PREPARED_BUCKET,
    path,
    mime_type: OUTPUT_MIME,
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    byte_size: outBytes.byteLength,
    source_hash,
    reused: false,
  };
}

/**
 * Mint a short-lived signed URL for the prepared object and verify Meta will
 * be able to fetch it anonymously. Never stores or logs the query string.
 */
export async function mintAndVerifySignedUrl(
  bucket: string,
  path: string,
  expiresInSec = DEFAULT_SIGNED_URL_TTL_SEC,
): Promise<{ url: string; contentType: string; byteSize: number; expiresInSec: number }> {
  const ttl = Math.min(Math.max(60, expiresInSec | 0), MAX_SIGNED_URL_TTL_SEC);
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, ttl);
  if (error || !data?.signedUrl) {
    throw new Error(`Could not sign prepared media URL: ${error?.message ?? "unknown"}`);
  }

  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(data.signedUrl, { method: "HEAD", signal: ctrl.signal });
    if (res.status !== 200) throw new Error(`Signed URL HEAD returned ${res.status}`);
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.toLowerCase().startsWith("image/jpeg")) {
      throw new Error(`Signed URL returned unexpected content-type`);
    }
    const cl = Number(res.headers.get("content-length") ?? 0);
    return { url: data.signedUrl, contentType: ct, byteSize: cl, expiresInSec: ttl };
  } finally {
    clearTimeout(to);
  }
}
