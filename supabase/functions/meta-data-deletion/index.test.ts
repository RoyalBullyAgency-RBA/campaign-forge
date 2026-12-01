// Pins what meta-data-deletion does today: Meta's data deletion callback posts
// a signed_request, as a form, JSON or multipart body. Anything but POST is
// 405, a missing META_APP_SECRET or APP_URL is 500, a body without a
// signed_request is 400, and one whose signature, algorithm or user_id doesn't
// check out is 400 "Invalid signature". A random 48-hex-digit confirmation
// code is made and only its SHA-256 stored, with the Meta user, as a
// processing deletion request. Every connection of that Meta user is then
// disconnected (revoked at Meta, wiped through meta_disconnect_local, its
// credentials counted to zero). When all are gone the request is marked
// completed and the answer is 200 with the status page URL and the code;
// otherwise, or when the completed mark fails, it is marked failed and the
// answer is a 500 with the same URL and code. The signed requests are signed
// with a made-up app secret; the database and Meta's Graph API are faked at
// fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { encryptToken } from "../_shared/metaCrypto.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const GRAPH = "https://graph.facebook.com/v21.0";
const APP_URL = "https://app.example";
const APP_SECRET = "made-up-meta-app-secret";
// The same key as the other Meta tests: metaCrypto keeps the first key it imports.
const ENCRYPTION_KEY = btoa("0123456789abcdef0123456789abcdef");
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  META_APP_ID: "meta-app-id",
  META_APP_SECRET: APP_SECRET,
  META_OAUTH_REDIRECT_URI: `${APP_URL}/meta/callback`,
  APP_URL,
  META_TOKEN_ENCRYPTION_KEY: ENCRYPTION_KEY,
  META_GRAPH_API_VERSION: "v21.0",
};
const META_USER_ID = "10203040506070";
const CONNECTION_ID = "d4e5f6a7-b8c9-4d0e-81f2-c3d4e5f6a7b8";
const REQUEST_ID = "e5f6a7b8-c9d0-4e1f-92a3-d4e5f6a7b8c9";
const USER_TOKEN = "facebook-user-token";

const fn = await loadFunction("meta-data-deletion", ENV);
const userCredential = await encryptToken(USER_TOKEN, ENCRYPTION_KEY);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** A signed_request as Meta builds it: base64url(HMAC-SHA256 of the encoded payload) "." base64url(payload JSON). */
async function signedRequest(payload: unknown, secret = APP_SECRET): Promise<string> {
  const encoded = base64url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded)));
  return `${base64url(signature)}.${encoded}`;
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const PAYLOAD = { algorithm: "HMAC-SHA256", expires: 0, issued_at: 1764417600, user_id: META_USER_ID };
const SIGNED = await signedRequest(PAYLOAD);

function deletionRequest(body: BodyInit | null, contentType: string | null = "application/x-www-form-urlencoded", method = "POST") {
  const headers = new Headers();
  if (contentType !== null) headers.set("Content-Type", contentType);
  return new Request(`${URL_BASE}/functions/v1/meta-data-deletion`, { method, headers, body });
}

function formRequest(signed = SIGNED) {
  return deletionRequest(new URLSearchParams({ signed_request: signed }).toString());
}

/** PostgREST's error body. */
function postgrestError(message: string, code = "42501", status = 400) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

/** PostgREST's answer to a head request counting `count` rows. */
function counted(count: number) {
  return () =>
    new Response(null, { status: 200, headers: { "Content-Range": count === 0 ? "*/0" : `0-${String(count - 1)}/${String(count)}` } });
}

interface World {
  insert?: Route["respond"];
  connections?: Route["respond"];
  remaining?: Route["respond"];
  /** The completed or failed mark, told which. */
  mark?: (status: unknown) => Response;
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  return [
    rest("POST", "meta_data_deletion_requests", world.insert ?? (() => Response.json({ id: REQUEST_ID }, { status: 201 }))),
    rest("PATCH", "meta_data_deletion_requests", async (request) => {
      const body: unknown = await request.json();
      return (world.mark ?? (() => new Response(null, { status: 204 })))(isRecord(body) ? body["status"] : undefined);
    }),
    rest("GET", "meta_connections", (request) => {
      const id = new URL(request.url).searchParams.get("id");
      if (id === null) return (world.connections ?? (() => Response.json([{ id: CONNECTION_ID }])))(request);
      return Response.json([{ id: id.replace(/^eq\./, ""), meta_user_id: META_USER_ID }]);
    }),
    rest("GET", "meta_credentials", () => Response.json([{ token_ciphertext: userCredential.ciphertext, token_iv: userCredential.iv }])),
    { method: "DELETE", url: `${GRAPH}/${META_USER_ID}/permissions`, respond: () => Response.json({ success: true }) },
    rest("POST", "rpc/meta_disconnect_local", () => new Response(null, { status: 204 })),
    rest("HEAD", "meta_credentials", world.remaining ?? counted(0)),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function logged(logs: { level: string; args: unknown[] }[]) {
  return logs.map((line) => [line.level, ...line.args]);
}

function bodyOf(request: RecordedRequest | undefined): Row {
  const body: unknown = JSON.parse(request?.body ?? "null");
  if (!isRecord(body)) throw new Error(`not a JSON object: ${String(request?.body)}`);
  return body;
}

/** Checks the answer is the status page URL for its own confirmation code, and returns the code. */
async function confirmation(response: Response): Promise<string> {
  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body["confirmation_code"] !== "string") throw new Error(`no confirmation_code in ${JSON.stringify(body)}`);
  assertEquals(Object.keys(body), ["url", "confirmation_code"]);
  assert(/^[0-9a-f]{48}$/.test(body["confirmation_code"]), body["confirmation_code"]);
  assertEquals(body["url"], `${APP_URL}/data-deletion?code=${body["confirmation_code"]}`);
  return body["confirmation_code"];
}

const INSERT = `POST ${REST}/meta_data_deletion_requests?select=id`;
const MARK = `PATCH ${REST}/meta_data_deletion_requests?id=eq.${REQUEST_ID}`;
const READ_CONNECTIONS = `GET ${REST}/meta_connections?select=id&meta_user_id=eq.${META_USER_ID}`;
const DISCONNECT = [
  `GET ${REST}/meta_connections?select=id,meta_user_id&id=eq.${CONNECTION_ID}`,
  `GET ${REST}/meta_credentials?select=token_ciphertext,token_iv&connection_id=eq.${CONNECTION_ID}&credential_kind=eq.facebook_user&meta_account_id=is.null`,
  `DELETE ${GRAPH}/${META_USER_ID}/permissions`,
  `POST ${REST}/rpc/meta_disconnect_local`,
  `HEAD ${REST}/meta_credentials?select=id&connection_id=eq.${CONNECTION_ID}`,
];

Deno.test("meta-data-deletion: anything but POST is 405 and calls nothing", async () => {
  for (const method of ["GET", "OPTIONS"]) {
    const { response, requests } = await fn.call(deletionRequest(null, null, method), routes());
    assertEquals(response.status, 405, method);
    assertEquals(await response.text(), "Method not allowed");
    assertEquals(requests, []);
  }
});

Deno.test("meta-data-deletion: without META_APP_SECRET or APP_URL it is 500 and logged, before the body is read", async () => {
  for (const missing of [{ META_APP_SECRET: "" }, { APP_URL: "" }]) {
    const unconfigured = await loadFunction("meta-data-deletion", { ...ENV, ...missing });
    const { response, requests, logs } = await unconfigured.call(formRequest(), routes());
    assertEquals(response.status, 500);
    assertEquals(await response.text(), "Server misconfigured");
    assertEquals(requests, []);
    assertEquals(logged(logs), [["error", "meta-data-deletion: missing META_APP_SECRET or APP_URL"]]);
  }
});

Deno.test("meta-data-deletion: a valid request stores the code's hash, disconnects the Meta user and answers the status URL", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(formRequest(), routes());
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  const code = await confirmation(response);
  assertEquals(summary(requests), [INSERT, READ_CONNECTIONS, ...DISCONNECT, MARK]);
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE))) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(bodyOf(requests[0]), { confirmation_code_hash: await sha256Hex(code), meta_user_id: META_USER_ID, status: "processing" });
  assertEquals(requests[0]?.headers["accept"], "application/vnd.pgrst.object+json");
  assert(!requests.some((r) => r.body.includes(code)));
  const mark = bodyOf(requests.at(-1));
  assertEquals(Object.keys(mark), ["status", "completed_at"]);
  assertEquals(mark["status"], "completed");
  const completedAt = Date.parse(String(mark["completed_at"]));
  assert(completedAt >= before && completedAt <= after, String(mark["completed_at"]));
  assertEquals(logs, []);
});

Deno.test("meta-data-deletion: every request gets a new code", async () => {
  const first = await confirmation((await fn.call(formRequest(), routes())).response);
  const second = await confirmation((await fn.call(formRequest(), routes())).response);
  assert(first !== second);
});

Deno.test("meta-data-deletion: the signed_request is read from JSON and multipart bodies too", async () => {
  const multipart = new FormData();
  multipart.set("signed_request", SIGNED);
  const requestsToSend = [
    deletionRequest(JSON.stringify({ signed_request: SIGNED }), "application/json"),
    new Request(`${URL_BASE}/functions/v1/meta-data-deletion`, { method: "POST", body: multipart }),
    deletionRequest(`signed_request=${SIGNED}`, null),
  ];
  for (const request of requestsToSend) {
    const { response, requests } = await fn.call(request, routes());
    assertEquals(response.status, 200);
    assertEquals(summary(requests), [INSERT, READ_CONNECTIONS, ...DISCONNECT, MARK]);
  }
});

Deno.test("meta-data-deletion: a body without a signed_request, or that can't be read, is 400 and calls nothing", async () => {
  const bodies: [BodyInit | null, string | null][] = [
    ["user_id=1", "application/x-www-form-urlencoded"],
    ["{not json", "application/json"],
    ["not multipart", "multipart/form-data; boundary=x"],
    [null, null],
  ];
  for (const [body, contentType] of bodies) {
    const { response, requests } = await fn.call(deletionRequest(body, contentType), routes());
    assertEquals(response.status, 400, String(contentType));
    assertEquals(await response.text(), "Bad Request");
    assertEquals(requests, []);
  }
});

Deno.test("meta-data-deletion: a signed_request that doesn't verify, or has no user_id, is 400 'Invalid signature' and isn't logged", async () => {
  const cases = [
    await signedRequest(PAYLOAD, "another-secret"),
    await signedRequest({ ...PAYLOAD, algorithm: "HMAC-SHA1" }),
    await signedRequest({ algorithm: "HMAC-SHA256", issued_at: 1764417600 }),
    "not-a-signed-request",
  ];
  for (const signed of cases) {
    const { response, requests, logs } = await fn.call(formRequest(signed), routes());
    assertEquals(response.status, 400, signed);
    assertEquals(await response.text(), "Invalid signature");
    assertEquals(requests, []);
    assertEquals(logs, []);
  }
});

Deno.test("meta-data-deletion: a failed request insert is 500 'Server error' before anything is disconnected", async () => {
  const insert = postgrestError("permission denied for table meta_data_deletion_requests");
  const { response, requests, logs } = await fn.call(formRequest(), routes({ insert }));
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Server error");
  assertEquals(summary(requests), [INSERT]);
  assertEquals(logged(logs), [["error", "data-deletion: request insert failed", "permission denied for table meta_data_deletion_requests"]]);
});

Deno.test("meta-data-deletion: a Meta user with no connections is completed straight away", async () => {
  const { response, requests } = await fn.call(formRequest(), routes({ connections: () => Response.json([]) }));
  assertEquals(response.status, 200);
  await confirmation(response);
  assertEquals(summary(requests), [INSERT, READ_CONNECTIONS, MARK]);
});

Deno.test("meta-data-deletion: a disconnect that fails marks the request failed and answers 500 with the status URL", async () => {
  const cases: World[] = [{ remaining: counted(1) }, { connections: postgrestError("permission denied for table meta_connections") }];
  for (const world of cases) {
    const { response, requests } = await fn.call(formRequest(), routes(world));
    assertEquals(response.status, 500);
    assertEquals(response.headers.get("Content-Type"), "application/json");
    await confirmation(response);
    assertEquals(summary(requests).at(-1), MARK);
    assertEquals(bodyOf(requests.at(-1)), { status: "failed", error_message: "Processing error" });
    assertEquals(requests.filter((r) => r.method === "PATCH").length, 1);
  }
});

Deno.test("meta-data-deletion: a failed completed mark is logged, then the request is marked failed and answered 500", async () => {
  const mark = (status: unknown) =>
    status === "completed"
      ? Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 400 })
      : new Response(null, { status: 204 });
  const { response, requests, logs } = await fn.call(formRequest(), routes({ mark }));
  assertEquals(response.status, 500);
  await confirmation(response);
  assertEquals(summary(requests), [INSERT, READ_CONNECTIONS, ...DISCONNECT, MARK, MARK]);
  assertEquals(bodyOf(requests.at(-1)), { status: "failed", error_message: "Processing error" });
  assertEquals(logged(logs), [["error", "data-deletion: mark complete failed", "permission denied"]]);
});

Deno.test("meta-data-deletion: a failed failed-mark is not checked and still answers 500 with the status URL", async () => {
  const mark = () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 400 });
  const { response, requests } = await fn.call(formRequest(), routes({ remaining: counted(1), mark }));
  assertEquals(response.status, 500);
  await confirmation(response);
  assertEquals(summary(requests).at(-1), MARK);
});
