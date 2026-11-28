// Pins what meta-deauthorize does today: Meta's deauthorization callback posts
// a signed_request, as a form, JSON or multipart body (any other content type
// is read as a form). Anything but POST is 405, a missing META_APP_SECRET is
// 500, a body without a signed_request is 400, and a request whose HMAC-SHA256
// signature, algorithm or user_id doesn't check out is 400 "Invalid
// signature", logging only the reason. Every connection of that Meta user is
// then disconnected: the Facebook user token revoked at Meta (best effort),
// the connection wiped through meta_disconnect_local and its credentials
// counted to zero. Only when all of them are gone is the answer
// { success: true }; otherwise it is a 500 { success: false }, so Meta
// retries. The signed requests are signed with a made-up app secret; the
// database and Meta's Graph API are faked at fetch, behind the real Supabase
// client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { encryptToken } from "../_shared/metaCrypto.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const GRAPH = "https://graph.facebook.com/v21.0";
const APP_SECRET = "made-up-meta-app-secret";
// The same key as the other Meta tests: metaCrypto keeps the first key it imports.
const ENCRYPTION_KEY = btoa("0123456789abcdef0123456789abcdef");
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  META_APP_ID: "meta-app-id",
  META_APP_SECRET: APP_SECRET,
  META_OAUTH_REDIRECT_URI: "https://app.example/meta/callback",
  APP_URL: "https://app.example",
  META_TOKEN_ENCRYPTION_KEY: ENCRYPTION_KEY,
  META_GRAPH_API_VERSION: "v21.0",
};
const META_USER_ID = "10203040506070";
const CONNECTION_ID = "b2c3d4e5-f6a7-4b8c-a9d0-a1b2c3d4e5f6";
const SECOND_CONNECTION_ID = "c3d4e5f6-a7b8-4c9d-b0e1-b2c3d4e5f6a7";
const USER_TOKEN = "facebook-user-token";

const fn = await loadFunction("meta-deauthorize", ENV);
const userCredential = await encryptToken(USER_TOKEN, ENCRYPTION_KEY);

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

const PAYLOAD = { algorithm: "HMAC-SHA256", expires: 0, issued_at: 1764417600, user_id: META_USER_ID };
const SIGNED = await signedRequest(PAYLOAD);

function deauthorizeRequest(body: BodyInit | null, contentType: string | null = "application/x-www-form-urlencoded", method = "POST") {
  const headers = new Headers();
  if (contentType !== null) headers.set("Content-Type", contentType);
  return new Request(`${URL_BASE}/functions/v1/meta-deauthorize`, { method, headers, body });
}

function formRequest(signed = SIGNED) {
  return deauthorizeRequest(new URLSearchParams({ signed_request: signed }).toString());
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
  /** The Meta user's connections. */
  connections?: Route["respond"];
  wipe?: Route["respond"];
  remaining?: Route["respond"];
  revoke?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  return [
    rest("GET", "meta_connections", (request) => {
      const id = new URL(request.url).searchParams.get("id");
      if (id === null) return (world.connections ?? (() => Response.json([{ id: CONNECTION_ID }])))(request);
      return Response.json([{ id: id.replace(/^eq\./, ""), meta_user_id: META_USER_ID }]);
    }),
    rest("GET", "meta_credentials", () => Response.json([{ token_ciphertext: userCredential.ciphertext, token_iv: userCredential.iv }])),
    { method: "DELETE", url: `${GRAPH}/${META_USER_ID}/permissions`, respond: world.revoke ?? (() => Response.json({ success: true })) },
    rest("POST", "rpc/meta_disconnect_local", world.wipe ?? (() => new Response(null, { status: 204 }))),
    rest("HEAD", "meta_credentials", world.remaining ?? counted(0)),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function logged(logs: Array<{ level: string; args: unknown[] }>) {
  return logs.map((line) => [line.level, ...line.args]);
}

const READ_CONNECTIONS = `GET ${REST}/meta_connections?select=id&meta_user_id=eq.${META_USER_ID}`;
function disconnect(id: string): string[] {
  return [
    `GET ${REST}/meta_connections?select=id,meta_user_id&id=eq.${id}`,
    `GET ${REST}/meta_credentials?select=token_ciphertext,token_iv&connection_id=eq.${id}&credential_kind=eq.facebook_user&meta_account_id=is.null`,
    `DELETE ${GRAPH}/${META_USER_ID}/permissions`,
    `POST ${REST}/rpc/meta_disconnect_local`,
    `HEAD ${REST}/meta_credentials?select=id&connection_id=eq.${id}`,
  ];
}

Deno.test("meta-deauthorize: anything but POST is 405 and calls nothing", async () => {
  for (const method of ["GET", "OPTIONS"]) {
    const { response, requests } = await fn.call(deauthorizeRequest(null, null, method), routes());
    assertEquals(response.status, 405, method);
    assertEquals(await response.text(), "Method not allowed");
    assertEquals(requests, []);
  }
});

Deno.test("meta-deauthorize: without META_APP_SECRET it is 500 and logged, before the body is read", async () => {
  const unconfigured = await loadFunction("meta-deauthorize", { ...ENV, META_APP_SECRET: "" });
  const { response, requests, logs } = await unconfigured.call(formRequest(), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Server misconfigured");
  assertEquals(requests, []);
  assertEquals(logged(logs), [["error", "meta-deauthorize: META_APP_SECRET missing"]]);
});

Deno.test("meta-deauthorize: a valid form post disconnects the Meta user's connection and answers success", async () => {
  const { response, requests, logs } = await fn.call(formRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(await response.json(), { success: true });
  assertEquals(summary(requests), [READ_CONNECTIONS, ...disconnect(CONNECTION_ID)]);
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE))) {
    assertEquals([request.headers.authorization, request.headers.apikey], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(requests.find((r) => r.url.startsWith(GRAPH))?.headers.authorization, `Bearer ${USER_TOKEN}`);
  assertEquals(requests.find((r) => r.url.endsWith("/rpc/meta_disconnect_local"))?.body, JSON.stringify({ _connection_id: CONNECTION_ID }));
  assertEquals(logs, []);
});

Deno.test("meta-deauthorize: the signed_request is read from JSON, multipart and untyped bodies too", async () => {
  const multipart = new FormData();
  multipart.set("signed_request", SIGNED);
  const bodies: Array<[BodyInit, string | null]> = [
    [JSON.stringify({ signed_request: SIGNED }), "application/json; charset=utf-8"],
    [multipart, null],
    [`signed_request=${SIGNED}`, "text/plain"],
    [`signed_request=${SIGNED}`, null],
  ];
  for (const [body, contentType] of bodies) {
    const request = contentType === null && body instanceof FormData
      ? new Request(`${URL_BASE}/functions/v1/meta-deauthorize`, { method: "POST", body })
      : deauthorizeRequest(body, contentType);
    const { response, requests } = await fn.call(request, routes());
    assertEquals(response.status, 200, String(contentType));
    assertEquals(summary(requests), [READ_CONNECTIONS, ...disconnect(CONNECTION_ID)]);
  }
});

Deno.test("meta-deauthorize: a body without a signed_request, or that can't be read, is 400 and calls nothing", async () => {
  const bodies: Array<[string | null, string | null]> = [
    ["", "application/x-www-form-urlencoded"],
    ["user_id=1", "application/x-www-form-urlencoded"],
    [JSON.stringify({}), "application/json"],
    ["{not json", "application/json"],
    ["not multipart", "multipart/form-data; boundary=x"],
    [null, null],
  ];
  for (const [body, contentType] of bodies) {
    const { response, requests, logs } = await fn.call(deauthorizeRequest(body, contentType), routes());
    assertEquals(response.status, 400, `${String(contentType)} ${body ?? "no body"}`);
    assertEquals(await response.text(), "Bad Request");
    assertEquals(requests, []);
    assertEquals(logs, []);
  }
});

Deno.test("meta-deauthorize: a signed_request that doesn't verify, or has no user_id, is 400 'Invalid signature', logging the reason", async () => {
  const [signature = "", payload = ""] = SIGNED.split(".");
  const cases: Array<[string, string | undefined]> = [
    [await signedRequest(PAYLOAD, "another-secret"), "bad_signature"],
    [`${signature}.${base64url(new TextEncoder().encode(JSON.stringify({ ...PAYLOAD, user_id: "999" })))}`, "bad_signature"],
    [await signedRequest({ ...PAYLOAD, algorithm: "HMAC-SHA1" }), "unsupported_algorithm"],
    [`${signature}.${base64url(new TextEncoder().encode("not json"))}`, "payload_not_json"],
    [`${signature}.${payload}.extra`, "malformed"],
    [payload, "malformed"],
    [`${signature}.a`, "decode_failed"],
    [await signedRequest({ algorithm: "HMAC-SHA256", issued_at: 1764417600 }), undefined],
  ];
  for (const [signed, reason] of cases) {
    const { response, requests, logs } = await fn.call(formRequest(signed), routes());
    assertEquals(response.status, 400, String(reason));
    assertEquals(await response.text(), "Invalid signature");
    assertEquals(requests, []);
    assertEquals(logged(logs), [["error", "meta-deauthorize: signature check failed", reason]]);
  }
});

Deno.test("meta-deauthorize: a numeric user_id is used as a string", async () => {
  const { response, requests } = await fn.call(formRequest(await signedRequest({ ...PAYLOAD, user_id: Number(META_USER_ID) })), routes());
  assertEquals(response.status, 200);
  assertEquals(summary(requests)[0], READ_CONNECTIONS);
});

Deno.test("meta-deauthorize: a Meta user with no connections, or several, is answered success once all are gone", async () => {
  const none = await fn.call(formRequest(), routes({ connections: () => Response.json([]) }));
  assertEquals(none.response.status, 200);
  assertEquals(await none.response.json(), { success: true });
  assertEquals(summary(none.requests), [READ_CONNECTIONS]);

  const several = await fn.call(formRequest(), routes({ connections: () => Response.json([{ id: CONNECTION_ID }, { id: SECOND_CONNECTION_ID }]) }));
  assertEquals(several.response.status, 200);
  assertEquals(summary(several.requests), [READ_CONNECTIONS, ...disconnect(CONNECTION_ID), ...disconnect(SECOND_CONNECTION_ID)]);
});

Deno.test("meta-deauthorize: a refused revoke at Meta still wipes the connection and answers success", async () => {
  const revoke = () =>
    Response.json({ error: { message: "Error validating access token", type: "OAuthException", code: 190, fbtrace_id: "AbCdEfGh" } }, { status: 400 });
  const { response, requests } = await fn.call(formRequest(), routes({ revoke }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { success: true });
  assertEquals(summary(requests), [READ_CONNECTIONS, ...disconnect(CONNECTION_ID)]);
});

Deno.test("meta-deauthorize: a failed connections read, wipe or check is 500 { success: false }, and every connection is still tried", async () => {
  const unread = await fn.call(formRequest(), routes({ connections: postgrestError("permission denied for table meta_connections") }));
  assertEquals(unread.response.status, 500);
  assertEquals(unread.response.headers.get("Content-Type"), "application/json");
  assertEquals(await unread.response.json(), { success: false });
  assertEquals(summary(unread.requests), [READ_CONNECTIONS]);
  assertEquals(logged(unread.logs), [["error", "[metaDisconnect] load conns by meta_user failed:", "permission denied for table meta_connections"]]);

  const wipe = postgrestError("function meta_disconnect_local does not exist", "42883", 404);
  const unwiped = await fn.call(formRequest(), routes({ wipe }));
  assertEquals(unwiped.response.status, 500);
  assertEquals(await unwiped.response.json(), { success: false });
  assertEquals(logged(unwiped.logs), [["error", "[metaDisconnect] meta_disconnect_local failed:", "function meta_disconnect_local does not exist"]]);

  const connections = () => Response.json([{ id: CONNECTION_ID }, { id: SECOND_CONNECTION_ID }]);
  const remaining: Route["respond"] = (request) =>
    new URL(request.url).searchParams.get("connection_id") === `eq.${CONNECTION_ID}` ? counted(1)() : counted(0)();
  const left = await fn.call(formRequest(), routes({ connections, remaining }));
  assertEquals(left.response.status, 500);
  assertEquals(await left.response.json(), { success: false });
  assertEquals(summary(left.requests), [READ_CONNECTIONS, ...disconnect(CONNECTION_ID), ...disconnect(SECOND_CONNECTION_ID)]);
});
