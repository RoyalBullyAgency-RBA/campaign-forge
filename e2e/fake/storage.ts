import { BackendError, UnknownRequest } from "./errors";
import { json, readObject, type FakeRequest, type FakeResponse } from "./http";
import { buckets } from "./rules";

export interface StoredFile {
  contentType: string;
  body: Buffer;
}

/** One transparent pixel. */
export const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

const notFound = () => new BackendError(400, "not_found", "Object not found");

/** The one file of a multipart upload. */
function uploaded(request: FakeRequest): StoredFile {
  const type = request.headers["content-type"] ?? "";
  if (request.body === null) throw new UnknownRequest(`upload without a body to ${request.url.pathname}`);
  const boundary = /^multipart\/form-data; boundary=(.+)$/.exec(type)?.[1];
  if (boundary === undefined) return { contentType: type, body: request.body };
  for (const part of request.body.toString("latin1").split(`--${boundary}`)) {
    const [head = "", ...rest] = part.split("\r\n\r\n");
    if (!head.includes("filename=")) continue;
    return {
      contentType: /content-type: (.+)/i.exec(head)?.[1]?.trim() ?? "application/octet-stream",
      body: Buffer.from(rest.join("\r\n\r\n").replace(/\r\n$/, ""), "latin1"),
    };
  }
  throw new UnknownRequest(`upload without a file to ${request.url.pathname}`);
}

/** Supabase Storage. */
export class FakeStorage {
  readonly #files = new Map<string, StoredFile>();
  readonly #tokens = new Map<string, string>();

  /** Puts a file in place, an image unless said otherwise. */
  add(bucket: string, path: string, file: StoredFile = { contentType: "image/png", body: PNG }): void {
    this.#files.set(this.#key(bucket, path), file);
  }

  get(bucket: string, path: string): StoredFile | undefined {
    return this.#files.get(this.#key(bucket, path));
  }

  /** The paths in a bucket. */
  paths(bucket: string): string[] {
    return [...this.#files.keys()]
      .filter((key) => key.startsWith(`${bucket}/`))
      .map((key) => key.slice(bucket.length + 1));
  }

  remove(bucket: string, paths: readonly string[]): string[] {
    return paths.filter((path) => this.#files.delete(this.#key(bucket, path)));
  }

  handle(path: string, request: FakeRequest, caller: string | null): FakeResponse {
    const [, mode, bucket = "", name] = /^object\/(?:(sign|public)\/)?([^/]+)(?:\/(.+))?$/.exec(path) ?? [];
    if (mode === "sign" && name !== undefined) {
      return request.method === "POST"
        ? this.#sign(bucket, name, request, caller)
        : this.#readSigned(bucket, name, request);
    }
    if (mode === "public" && name !== undefined && request.method === "GET") {
      if (buckets.get(bucket)?.public !== true) throw new BackendError(400, "not_found", "Bucket not found");
      return this.#read(bucket, name);
    }
    if (mode === undefined && caller !== null && request.method === "POST" && name !== undefined) {
      return this.#upload(bucket, name, request);
    }
    if (mode === undefined && caller !== null && request.method === "DELETE" && name === undefined) {
      const { prefixes } = readObject(request);
      if (!Array.isArray(prefixes)) throw new UnknownRequest(`delete without paths in bucket ${bucket}`);
      const removed = this.remove(bucket, prefixes.map(String));
      return json(removed.map((one) => ({ name: one, bucket_id: bucket, id: crypto.randomUUID() })));
    }
    throw new UnknownRequest(`${request.method} storage/v1/${path}`);
  }

  #key(bucket: string, path: string): string {
    if (!buckets.has(bucket)) throw new UnknownRequest(`bucket ${bucket}`);
    return `${bucket}/${path}`;
  }

  #upload(bucket: string, name: string, request: FakeRequest): FakeResponse {
    const key = this.#key(bucket, name);
    if (this.#files.has(key) && request.headers["x-upsert"] !== "true") {
      throw new BackendError(400, "Duplicate", "The resource already exists");
    }
    this.#files.set(key, uploaded(request));
    return json({ Id: crypto.randomUUID(), Key: key });
  }

  #sign(bucket: string, name: string, request: FakeRequest, caller: string | null): FakeResponse {
    const key = this.#key(bucket, name);
    const { expiresIn } = readObject(request);
    if (caller === null || typeof expiresIn !== "number") throw new UnknownRequest(`POST ${request.url.pathname}`);
    if (!this.#files.has(key)) throw notFound();
    const token = crypto.randomUUID();
    this.#tokens.set(token, key);
    return json({ signedURL: `/object/sign/${key}?token=${token}` });
  }

  #readSigned(bucket: string, name: string, request: FakeRequest): FakeResponse {
    const token = request.url.searchParams.get("token") ?? "";
    if (request.method !== "GET" || this.#tokens.get(token) !== this.#key(bucket, name)) {
      throw new UnknownRequest(`${request.method} ${request.url.pathname} without a token it was signed with`);
    }
    return this.#read(bucket, name);
  }

  #read(bucket: string, name: string): FakeResponse {
    const file = this.#files.get(this.#key(bucket, name));
    if (file === undefined) throw notFound();
    return { status: 200, headers: { "content-type": file.contentType }, body: file.body };
  }
}
