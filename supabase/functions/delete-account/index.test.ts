// Pins what delete-account does today: only a Bearer token whose claims the
// auth server accepts, with a sub, gets in. Every Meta connection of the
// caller is disconnected first, with the service role: the Facebook user token
// is decrypted and its permissions revoked at Meta (best effort: a failed or
// unconfigured revoke is logged and skipped), meta_disconnect_local wipes the
// connection, and the credentials must then count zero. If any connection
// fails, every one is still tried, the auth user is kept and the answer is a
// 500 asking to try again. Otherwise the auth user is deleted, for good. Thrown
// errors are 500 "Unexpected error" with only their message logged. The auth
// server, the database and Meta's Graph API are faked at fetch, behind the
// real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { encryptToken } from "../_shared/metaCrypto.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const GRAPH = "https://graph.facebook.com/v21.0";
// The same key as the other Meta tests: metaCrypto keeps the first key it imports.
const ENCRYPTION_KEY = btoa("0123456789abcdef0123456789abcdef");
const META_ENV = {
  META_APP_ID: "meta-app-id",
  META_APP_SECRET: "meta-app-secret",
  META_OAUTH_REDIRECT_URI: "https://app.example/meta/callback",
  APP_URL: "https://app.example",
  META_TOKEN_ENCRYPTION_KEY: ENCRYPTION_KEY,
  META_GRAPH_API_VERSION: "v21.0",
};
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  ...META_ENV,
};
const USER_ID = "08192a3b-4c5d-46e7-8f90-a1b2c3d4e5f6";
const CONNECTION_ID = "192a3b4c-5d6e-47f8-9012-b3c4d5e6f7a8";
const SECOND_CONNECTION_ID = "2a3b4c5d-6e7f-4809-a123-c4d5e6f7a8b9";
const META_USER_ID = "10203040506070";
const USER_TOKEN = "facebook-user-token";
const CORS_HEADERS =
  "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version";

const fn = await loadFunction("delete-account", ENV);
const userCredential = await encryptToken(USER_TOKEN, ENCRYPTION_KEY);

type Row = Record<string, unknown>;

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Row): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const CLAIMS = { sub: USER_ID, email: "leaving@example.test", role: "authenticated", aud: "authenticated", exp: 4102444800 };
const TOKEN = accessToken(CLAIMS);

function deleteRequest(authorization: string | null = `Bearer ${TOKEN}`) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/delete-account`, { method: "POST", headers, body: "{}" });
}

const AUTH_USER = {
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "leaving@example.test",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_anonymous: false,
};

/** GoTrue's GET /auth/v1/user answer for a valid access token. */
const signedIn: Route = { method: "GET", url: `${URL_BASE}/auth/v1/user`, respond: () => Response.json(AUTH_USER) };

/** PostgREST's error body. */
function postgrestError(message: string, code = "42501", status = 400) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

/** PostgREST's answer to a head request counting `count` rows. */
function counted(count: number) {
  return () =>
    new Response(null, { status: 200, headers: { "Content-Range": count === 0 ? "*/0" : `0-${String(count - 1)}/${String(count)}` } });
}

function rows(list: Row[]) {
  return () => Response.json(list);
}

interface World {
  /** The caller's connections read. */
  connections?: Route["respond"];
  /** Each connection's own read, by id. */
  connection?: (id: string) => Response;
  credential?: Route["respond"];
  revoke?: Route["respond"];
  wipe?: Route["respond"];
  remaining?: Route["respond"];
  deleteUser?: Route["respond"];
}

function connectionRow(id: string): Response {
  return Response.json([{ id, meta_user_id: META_USER_ID }]);
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({
    method,
    url: `${URL_BASE}/rest/v1/${path}`,
    respond,
  });
  return [
    signedIn,
    rest("GET", "meta_connections", (request) => {
      const params = new URL(request.url).searchParams;
      const id = params.get("id");
      if (id === null) return (world.connections ?? rows([{ id: CONNECTION_ID }]))(request);
      return (world.connection ?? connectionRow)(id.replace(/^eq\./, ""));
    }),
    rest(
      "GET",
      "meta_credentials",
      world.credential ?? rows([{ token_ciphertext: userCredential.ciphertext, token_iv: userCredential.iv }]),
    ),
    { method: "DELETE", url: `${GRAPH}/${META_USER_ID}/permissions`, respond: world.revoke ?? (() => Response.json({ success: true })) },
    rest("POST", "rpc/meta_disconnect_local", world.wipe ?? (() => new Response(null, { status: 204 }))),
    rest("HEAD", "meta_credentials", world.remaining ?? counted(0)),
    // GoTrue answers a successful admin delete with an empty object.
    { method: "DELETE", url: `${URL_BASE}/auth/v1/admin/users/${USER_ID}`, respond: world.deleteUser ?? (() => Response.json({})) },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function logged(logs: { level: string; args: unknown[] }[]) {
  return logs.map((line) => [line.level, ...line.args]);
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const READ_CONNECTIONS = `GET ${URL_BASE}/rest/v1/meta_connections?select=id&user_id=eq.${USER_ID}`;
function disconnect(id: string, revoked = true): string[] {
  return [
    `GET ${URL_BASE}/rest/v1/meta_connections?select=id,meta_user_id&id=eq.${id}`,
    `GET ${URL_BASE}/rest/v1/meta_credentials?select=token_ciphertext,token_iv&connection_id=eq.${id}&credential_kind=eq.facebook_user&meta_account_id=is.null`,
    ...(revoked ? [`DELETE ${GRAPH}/${META_USER_ID}/permissions`] : []),
    `POST ${URL_BASE}/rest/v1/rpc/meta_disconnect_local`,
    `HEAD ${URL_BASE}/rest/v1/meta_credentials?select=id&connection_id=eq.${id}`,
  ];
}
const DELETE_USER = `DELETE ${URL_BASE}/auth/v1/admin/users/${USER_ID}`;
const TRY_AGAIN = { error: "Could not remove connected Meta credentials. Please try again." };

Deno.test("delete-account: a preflight gets an empty answer with the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/delete-account`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), CORS_HEADERS);
  assertEquals(requests, []);
});

Deno.test("delete-account: without a Bearer token, or with one that isn't a JWT, it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(deleteRequest(authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("delete-account: a token the auth server rejects, or one without a sub, is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const refused = await fn.call(deleteRequest(), [rejected]);
  assertEquals(refused.response.status, 401);
  assertEquals(await refused.response.json(), { error: "Unauthorized" });
  assertEquals(summary(refused.requests), [AUTH]);
  assertEquals([refused.requests[0]?.headers["authorization"], refused.requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);

  const noSub = accessToken({ email: "leaving@example.test", role: "authenticated", aud: "authenticated", exp: 4102444800 });
  const missingSub: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid claim: missing sub claim" }, { status: 403 }),
  };
  const anonymous = await fn.call(deleteRequest(`Bearer ${noSub}`), [missingSub, ...routes().slice(1)]);
  assertEquals(anonymous.response.status, 401);
  assertEquals(await anonymous.response.json(), { error: "Unauthorized" });
  assertEquals(summary(anonymous.requests), [AUTH]);
});

Deno.test("delete-account: an expired token is 500 'Unexpected error', logging only its message", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(deleteRequest(`Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Unexpected error" });
  assertEquals(requests, []);
  assertEquals(logged(logs), [["error", "delete-account exception:", "JWT has expired"]]);
});

Deno.test("delete-account: the Meta connection is revoked and wiped, then the auth user is deleted for good", async () => {
  const { response, requests, logs } = await fn.call(deleteRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await response.json(), { success: true });
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID), DELETE_USER]);
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE)).slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  const revoke = requests.find((r) => r.url.startsWith(GRAPH));
  assertEquals(revoke?.headers["authorization"], `Bearer ${USER_TOKEN}`);
  assertEquals(requests.find((r) => r.url.endsWith("/rpc/meta_disconnect_local"))?.body, JSON.stringify({ _connection_id: CONNECTION_ID }));
  assertEquals(requests.find((r) => r.method === "HEAD")?.headers["prefer"], "count=exact");
  assertEquals(requests.at(-1)?.body, JSON.stringify({ should_soft_delete: false }));
  assertEquals(logs, []);
});

Deno.test("delete-account: a caller with no Meta connection is deleted straight away", async () => {
  const { response, requests } = await fn.call(deleteRequest(), routes({ connections: rows([]) }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, DELETE_USER]);
});

Deno.test("delete-account: every connection is disconnected in turn", async () => {
  const connections = rows([{ id: CONNECTION_ID }, { id: SECOND_CONNECTION_ID }]);
  const { response, requests } = await fn.call(deleteRequest(), routes({ connections }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID), ...disconnect(SECOND_CONNECTION_ID), DELETE_USER]);
});

Deno.test("delete-account: a failed connections read keeps the user and is 500, asking to try again", async () => {
  const { response, requests, logs } = await fn.call(deleteRequest(), routes({ connections: postgrestError("permission denied for table meta_connections") }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), TRY_AGAIN);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS]);
  assertEquals(logged(logs), [["error", "[metaDisconnect] load conns by app user failed:", "permission denied for table meta_connections"]]);
});

Deno.test("delete-account: a connection gone by the time it is read counts as disconnected", async () => {
  const { response, requests } = await fn.call(deleteRequest(), routes({ connection: () => Response.json([]) }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, disconnect(CONNECTION_ID)[0], DELETE_USER]);
});

Deno.test("delete-account: a failed or refused revoke at Meta is skipped and the user is still deleted", async () => {
  const revokes: Route["respond"][] = [
    () => Response.json({ error: { message: "Error validating access token", type: "OAuthException", code: 190 } }, { status: 400 }),
    () => Promise.reject(new TypeError("error sending request")),
  ];
  for (const revoke of revokes) {
    const { response, requests } = await fn.call(deleteRequest(), routes({ revoke }));
    assertEquals(response.status, 200);
    assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID), DELETE_USER]);
  }
});

Deno.test("delete-account: no stored user token, or no Meta user id, skips the revoke", async () => {
  const noCredential = await fn.call(deleteRequest(), routes({ credential: rows([]) }));
  assertEquals(noCredential.response.status, 200);
  assertEquals(summary(noCredential.requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID, false), DELETE_USER]);

  const noMetaUser = await fn.call(deleteRequest(), routes({ connection: (id) => Response.json([{ id, meta_user_id: null }]) }));
  assertEquals(noMetaUser.response.status, 200);
  assertEquals(summary(noMetaUser.requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID, false), DELETE_USER]);
});

Deno.test("delete-account: a token that won't decrypt is logged and the revoke skipped", async () => {
  const other = await encryptToken("other-token", ENCRYPTION_KEY);
  const credential = rows([{ token_ciphertext: other.ciphertext, token_iv: userCredential.iv }]);
  const { response, requests, logs } = await fn.call(deleteRequest(), routes({ credential }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID, false), DELETE_USER]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "[metaDisconnect] upstream revoke failed:"]]);
});

Deno.test("delete-account: without the Meta settings the revoke stage is logged and skipped, and the wipe still runs", async () => {
  const unconfigured = await loadFunction("delete-account", { ...ENV, META_APP_ID: "" });
  const { response, requests, logs } = await unconfigured.call(deleteRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, disconnect(CONNECTION_ID)[0], ...disconnect(CONNECTION_ID).slice(-2), DELETE_USER]);
  assertEquals(logged(logs), [["error", "[metaDisconnect] revoke stage error:", "Meta configuration missing: META_APP_ID"]]);
});

Deno.test("delete-account: a connection that can't be read, wiped or checked, or keeps credentials, keeps the user and is 500", async () => {
  const cases: [World, string[]][] = [
    [{ connection: () => Response.json({ code: "42501", details: null, hint: null, message: "denied" }, { status: 400 }) }, []],
    [{ wipe: postgrestError("function meta_disconnect_local does not exist", "42883", 404) }, [
      "[metaDisconnect] meta_disconnect_local failed:",
    ]],
    [{ remaining: postgrestError("permission denied for table meta_credentials") }, []],
    [{ remaining: counted(1) }, []],
  ];
  for (const [world, logLines] of cases) {
    const { response, requests, logs } = await fn.call(deleteRequest(), routes(world));
    assertEquals(response.status, 500);
    assertEquals(await response.json(), TRY_AGAIN);
    assertEquals(requests.some((r) => r.method === "DELETE" && r.url.startsWith(`${URL_BASE}/auth/`)), false);
    assertEquals(logs.map((line) => line.args[0]), logLines);
  }
});

Deno.test("delete-account: a failing connection doesn't stop the next one from being disconnected", async () => {
  const connections = rows([{ id: CONNECTION_ID }, { id: SECOND_CONNECTION_ID }]);
  const remaining: Route["respond"] = (request) =>
    new URL(request.url).searchParams.get("connection_id") === `eq.${CONNECTION_ID}` ? counted(1)() : counted(0)();
  const { response, requests } = await fn.call(deleteRequest(), routes({ connections, remaining }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), TRY_AGAIN);
  assertEquals(summary(requests), [AUTH, READ_CONNECTIONS, ...disconnect(CONNECTION_ID), ...disconnect(SECOND_CONNECTION_ID)]);
});

Deno.test("delete-account: a failed auth user delete is 500 with its message, and is logged", async () => {
  const deleteUser = () => Response.json({ code: 404, error_code: "user_not_found", msg: "User not found" }, { status: 404 });
  const { response, logs } = await fn.call(deleteRequest(), routes({ deleteUser }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "User not found" });
  assertEquals(logged(logs), [["error", "delete-account error:", "User not found"]]);
});
