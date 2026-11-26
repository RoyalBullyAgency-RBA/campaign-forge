/** One request to the fake host, read once. */
export interface FakeRequest {
  method: string;
  url: URL;
  headers: Readonly<Record<string, string>>;
  body: Buffer | null;
}

export interface FakeResponse {
  status: number;
  headers?: Record<string, string>;
  body?: string | Buffer;
}

export const json = (value: unknown, status = 200): FakeResponse => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(value),
});

export function readJson(request: FakeRequest): unknown {
  return request.body === null || request.body.length === 0 ? undefined : JSON.parse(request.body.toString("utf8"));
}

export function readObject(request: FakeRequest): Record<string, unknown> {
  const value = readJson(request) ?? {};
  if (typeof value !== "object" || Array.isArray(value)) throw new Error(`${request.url.pathname} got no JSON object`);
  return value as Record<string, unknown>;
}

/** A field that must be text, or undefined. */
export const text = (value: unknown): string | undefined =>
  typeof value === "string" && value !== "" ? value : undefined;
