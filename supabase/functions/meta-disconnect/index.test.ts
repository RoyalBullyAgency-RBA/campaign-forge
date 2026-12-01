// Pins what meta-disconnect does today: a preflight gets CORS headers whose
// origin is APP_URL, anything but POST is 405, and only a Bearer token whose
// claims the auth server accepts, with a sub, gets in; there is no try/catch,
// so a thrown error is the runtime's plain 500. A body without connection_id
// is 400, a connection that can't be read is 404, and only the owner of a
// personal connection or the team's owner may disconnect, never a team admin.
// The disconnect revokes the Facebook user token at Meta (best effort: a
// failed or unconfigured revoke is logged or skipped and answered as
// upstream_revoked false), wipes the connection through meta_disconnect_local
// and then must count no credentials left; otherwise it is 500 asking to retry,
// logging only the failure's code. The auth server, the database and Meta's
// Graph API are faked at fetch, behind the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { encryptToken } from "../_shared/metaCrypto.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const GRAPH = "https://graph.facebook.com/v21.0";
const APP_URL = "https://app.example";
// The same key as the other Meta tests: metaCrypto keeps the first key it imports.
const ENCRYPTION_KEY = btoa("0123456789abcdef0123456789abcdef");
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  META_APP_ID: "meta-app-id",
  META_APP_SECRET: "meta-app-secret",
  META_OAUTH_REDIRECT_URI: `${APP_URL}/meta/callback`,
  APP_URL,
  META_TOKEN_ENCRYPTION_KEY: ENCRYPTION_KEY,
  META_GRAPH_API_VERSION: "v21.0",
};
const USER_ID = "d2e3f4a5-b6c7-4d8e-89fa-c1d2e3f4a5b6";
const OTHER_USER_ID = "e3f4a5b6-c7d8-4e9f-9a0b-d2e3f4a5b6c7";
const TEAM_ID = "f4a5b6c7-d8e9-4f0a-ab1c-e3f4a5b6c7d8";
const CONNECTION_ID = "a5b6c7d8-e9f0-4a1b-bc2d-f4a5b6c7d8e9";
const META_USER_ID = "10203040506070";
const USER_TOKEN = "facebook-user-token";

const fn = await loadFunction("meta-disconnect", ENV);
const userCredential = await encryptToken(USER_TOKEN, ENCRYPTION_KEY);

type Row = Record<string, unknown>;

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Row): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const CLAIMS = { sub: USER_ID, email: "owner@example.test", role: "authenticated", aud: "authenticated", exp: 4102444800 };
const TOKEN = accessToken(CLAIMS);

function disconnectRequest(body: unknown = { connection_id: CONNECTION_ID }, authorization: string | null = `Bearer ${TOKEN}`, method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Request(`${URL_BASE}/functions/v1/meta-disconnect`, { method, headers, body: method === "GET" ? undefined : text });
}

const AUTH_USER = {
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "owner@example.test",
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

function connectionRow(overrides: Row = {}): Row {
  return { id: CONNECTION_ID, user_id: USER_ID, team_id: null, allow_team_admin_publishing: false, status: "active", ...overrides };
}

interface World {
  /** The authorization read of the connection. */
  connection?: Route["respond"];
  /** The disconnect's own read of the connection. */
  disconnecting?: Route["respond"];
  team?: Route["respond"];
  credential?: Route["respond"];
  revoke?: Route["respond"];
  wipe?: Route["respond"];
  remaining?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  return [
    signedIn,
    rest("GET", "meta_connections", (request) => {
      const select = new URL(request.url).searchParams.get("select");
      if (select === "id,meta_user_id") {
        return (world.disconnecting ?? (() => Response.json([{ id: CONNECTION_ID, meta_user_id: META_USER_ID }])))(request);
      }
      return (world.connection ?? (() => Response.json([connectionRow()])))(request);
    }),
    rest("GET", "teams", world.team ?? (() => Response.json([{ owner_id: USER_ID }]))),
    rest(
      "GET",
      "meta_credentials",
      world.credential ?? (() => Response.json([{ token_ciphertext: userCredential.ciphertext, token_iv: userCredential.iv }])),
    ),
    { method: "DELETE", url: `${GRAPH}/${META_USER_ID}/permissions`, respond: world.revoke ?? (() => Response.json({ success: true })) },
    rest("POST", "rpc/meta_disconnect_local", world.wipe ?? (() => new Response(null, { status: 204 }))),
    rest("HEAD", "meta_credentials", world.remaining ?? counted(0)),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function logged(logs: { level: string; args: unknown[] }[]) {
  return logs.map((line) => [line.level, ...line.args]);
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const LOAD = `GET ${REST}/meta_connections?select=id,user_id,team_id,allow_team_admin_publishing,status&id=eq.${CONNECTION_ID}`;
const TEAM = `GET ${REST}/teams?select=owner_id&id=eq.${TEAM_ID}`;
const READ_CONNECTION = `GET ${REST}/meta_connections?select=id,meta_user_id&id=eq.${CONNECTION_ID}`;
const READ_CREDENTIAL =
  `GET ${REST}/meta_credentials?select=token_ciphertext,token_iv&connection_id=eq.${CONNECTION_ID}&credential_kind=eq.facebook_user&meta_account_id=is.null`;
const REVOKE = `DELETE ${GRAPH}/${META_USER_ID}/permissions`;
const WIPE = `POST ${REST}/rpc/meta_disconnect_local`;
const COUNT = `HEAD ${REST}/meta_credentials?select=id&connection_id=eq.${CONNECTION_ID}`;
const DISCONNECT = [READ_CONNECTION, READ_CREDENTIAL, REVOKE, WIPE, COUNT];
const RETRY = { error: "Disconnect could not be completed. Please retry." };

Deno.test("meta-disconnect: a preflight gets an empty answer with APP_URL as the allowed origin and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/meta-disconnect`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(Object.fromEntries(response.headers), {
    "access-control-allow-origin": APP_URL,
    "vary": "Origin",
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
  });
  assertEquals(requests, []);
});

Deno.test("meta-disconnect: anything but POST is 405 and calls nothing", async () => {
  const { response, requests } = await fn.call(disconnectRequest({}, `Bearer ${TOKEN}`, "GET"), routes());
  assertEquals(response.status, 405);
  assertEquals(await response.json(), { error: "Method not allowed" });
  assertEquals(requests, []);
});

Deno.test("meta-disconnect: without a Bearer token, with one that isn't a JWT, or one the auth server rejects, it is 401", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(disconnectRequest(undefined, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const refused = await fn.call(disconnectRequest(), [rejected, ...routes().slice(1)]);
  assertEquals(refused.response.status, 401);
  assertEquals(summary(refused.requests), [AUTH]);
  assertEquals([refused.requests[0]?.headers["authorization"], refused.requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("meta-disconnect: an expired token throws, which the runtime answers with a plain 500", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(disconnectRequest(undefined, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Internal Server Error");
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0] instanceof Error ? line.args[0].message : line.args[0]]), [["error", "JWT has expired"]]);
});

Deno.test("meta-disconnect: a body that isn't JSON, or has no connection_id, is 400 after the auth check", async () => {
  for (const body of ["not json", {}]) {
    const { response, requests } = await fn.call(disconnectRequest(body), routes());
    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: "connection_id required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("meta-disconnect: a connection that is missing or can't be read is 404", async () => {
  for (const connection of [() => Response.json([]), postgrestError("permission denied for table meta_connections")]) {
    const { response, requests } = await fn.call(disconnectRequest(), routes({ connection }));
    assertEquals(response.status, 404);
    assertEquals(await response.json(), { error: "Not found" });
    assertEquals(summary(requests), [AUTH, LOAD]);
  }
});

Deno.test("meta-disconnect: the owner's connection is revoked at Meta, wiped and checked empty", async () => {
  const { response, requests, logs } = await fn.call(disconnectRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), APP_URL);
  assertEquals(await response.json(), { ok: true, upstream_revoked: true });
  assertEquals(summary(requests), [AUTH, LOAD, ...DISCONNECT]);
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE)).slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(requests.find((r) => r.url.startsWith(GRAPH))?.headers["authorization"], `Bearer ${USER_TOKEN}`);
  assertEquals(requests.find((r) => r.url.endsWith("/rpc/meta_disconnect_local"))?.body, JSON.stringify({ _connection_id: CONNECTION_ID }));
  assertEquals(requests.find((r) => r.method === "HEAD")?.headers["prefer"], "count=exact");
  assertEquals(logs, []);
});

Deno.test("meta-disconnect: someone else's personal connection is 403 and nothing is disconnected", async () => {
  const connection = () => Response.json([connectionRow({ user_id: OTHER_USER_ID })]);
  const { response, requests } = await fn.call(disconnectRequest(), routes({ connection }));
  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: "Only the owner or team owner can disconnect" });
  assertEquals(summary(requests), [AUTH, LOAD]);
});

Deno.test("meta-disconnect: a team connection is disconnected by the team's owner only, never by an admin", async () => {
  const connection = () => Response.json([connectionRow({ user_id: OTHER_USER_ID, team_id: TEAM_ID, allow_team_admin_publishing: true })]);
  const owner = await fn.call(disconnectRequest(), routes({ connection }));
  assertEquals(owner.response.status, 200);
  assertEquals(summary(owner.requests), [AUTH, LOAD, TEAM, ...DISCONNECT]);

  for (const team of [() => Response.json([{ owner_id: OTHER_USER_ID }]), () => Response.json([])]) {
    const { response, requests } = await fn.call(disconnectRequest(), routes({ connection, team }));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Only the owner or team owner can disconnect" });
    assertEquals(summary(requests), [AUTH, LOAD, TEAM]);
  }
});

Deno.test("meta-disconnect: a refused or failed revoke at Meta still wipes the connection and answers upstream_revoked false", async () => {
  const revokes: Route["respond"][] = [
    () => Response.json({ error: { message: "Error validating access token", type: "OAuthException", code: 190, fbtrace_id: "AbCdEfGh" } }, { status: 400 }),
    () => Promise.reject(new TypeError("error sending request")),
  ];
  for (const revoke of revokes) {
    const { response, requests, logs } = await fn.call(disconnectRequest(), routes({ revoke }));
    assertEquals(response.status, 200);
    assertEquals(await response.json(), { ok: true, upstream_revoked: false });
    assertEquals(summary(requests), [AUTH, LOAD, ...DISCONNECT]);
    assertEquals(logs, []);
  }
});

Deno.test("meta-disconnect: no stored user token, or no Meta user id, skips the revoke", async () => {
  const noCredential = await fn.call(disconnectRequest(), routes({ credential: () => Response.json([]) }));
  assertEquals(await noCredential.response.json(), { ok: true, upstream_revoked: false });
  assertEquals(summary(noCredential.requests), [AUTH, LOAD, READ_CONNECTION, READ_CREDENTIAL, WIPE, COUNT]);

  const disconnecting = () => Response.json([{ id: CONNECTION_ID, meta_user_id: null }]);
  const noMetaUser = await fn.call(disconnectRequest(), routes({ disconnecting }));
  assertEquals(await noMetaUser.response.json(), { ok: true, upstream_revoked: false });
  assertEquals(summary(noMetaUser.requests), [AUTH, LOAD, READ_CONNECTION, READ_CREDENTIAL, WIPE, COUNT]);
});

Deno.test("meta-disconnect: a token that won't decrypt is logged and the revoke skipped", async () => {
  const other = await encryptToken("other-token", ENCRYPTION_KEY);
  const credential = () => Response.json([{ token_ciphertext: other.ciphertext, token_iv: userCredential.iv }]);
  const { response, requests, logs } = await fn.call(disconnectRequest(), routes({ credential }));
  assertEquals(await response.json(), { ok: true, upstream_revoked: false });
  assertEquals(summary(requests), [AUTH, LOAD, READ_CONNECTION, READ_CREDENTIAL, WIPE, COUNT]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "[metaDisconnect] upstream revoke failed:"]]);
});

Deno.test("meta-disconnect: without the Meta settings the revoke stage is logged and skipped, and the wipe still runs", async () => {
  const unconfigured = await loadFunction("meta-disconnect", { ...ENV, META_APP_ID: "" });
  const { response, requests, logs } = await unconfigured.call(disconnectRequest(), routes());
  assertEquals(await response.json(), { ok: true, upstream_revoked: false });
  assertEquals(summary(requests), [AUTH, LOAD, READ_CONNECTION, WIPE, COUNT]);
  assertEquals(logged(logs), [["error", "[metaDisconnect] revoke stage error:", "Meta configuration missing: META_APP_ID"]]);
});

Deno.test("meta-disconnect: a connection gone by the time it is disconnected counts as disconnected", async () => {
  const { response, requests } = await fn.call(disconnectRequest(), routes({ disconnecting: () => Response.json([]) }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, upstream_revoked: false });
  assertEquals(summary(requests), [AUTH, LOAD, READ_CONNECTION]);
});

Deno.test("meta-disconnect: a disconnect that can't read, wipe or verify the connection is 500 asking to retry, logging its code", async () => {
  const cases: [World, string[], unknown[][]][] = [
    [{ disconnecting: postgrestError("permission denied") }, [READ_CONNECTION], [["error", "[meta-disconnect] failure", "load_failed"]]],
    [{ wipe: postgrestError("function meta_disconnect_local does not exist", "42883", 404) }, [READ_CONNECTION, READ_CREDENTIAL, REVOKE, WIPE], [
      ["error", "[metaDisconnect] meta_disconnect_local failed:", "function meta_disconnect_local does not exist"],
      ["error", "[meta-disconnect] failure", "local_wipe_failed"],
    ]],
    [{ remaining: postgrestError("permission denied for table meta_credentials") }, DISCONNECT, [[
      "error",
      "[meta-disconnect] failure",
      "verification_failed",
    ]]],
    [{ remaining: counted(2) }, DISCONNECT, [["error", "[meta-disconnect] failure", "credentials_still_present"]]],
  ];
  for (const [world, disconnect, logLines] of cases) {
    const { response, requests, logs } = await fn.call(disconnectRequest(), routes(world));
    assertEquals(response.status, 500);
    assertEquals(await response.json(), RETRY);
    assertEquals(summary(requests), [AUTH, LOAD, ...disconnect]);
    assertEquals(logged(logs), logLines);
  }
});
