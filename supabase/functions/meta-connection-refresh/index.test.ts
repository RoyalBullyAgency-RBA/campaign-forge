// Pins what meta-connection-refresh does today: a preflight gets CORS headers
// whose origin is APP_URL, anything but POST is 405, and only a Bearer token
// whose claims the auth server accepts, with a sub, gets in. A body without
// connection_id is 400, a connection that can't be read is 404, and only its
// manager may refresh it: the owner of a personal connection, the team's
// owner, or an active team admin when admin publishing is allowed. The stored
// Facebook user token is read and decrypted (409 asking to reconnect when it
// is missing or unreadable); if Meta refuses the permissions read the
// connection is marked reconnect_required and the answer is a 200 saying so.
// Otherwise the scopes and status are written, each Page and Instagram account
// Meta still lists is updated in place by its external id, and every other
// account is marked revoked; a missing required scope leaves nothing able to
// publish. A failed Pages read skips the account updates. Account writes are
// not checked. Missing Meta settings and thrown errors are 500 "Refresh
// failed". No answer carries a token. The auth server, the database and Meta's
// Graph API are faked at fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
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
const USER_ID = "b6c7d8e9-f0a1-4b2c-8d3e-a5b6c7d8e9f0";
const OTHER_USER_ID = "c7d8e9f0-a1b2-4c3d-9e4f-b6c7d8e9f0a1";
const TEAM_ID = "d8e9f0a1-b2c3-4d4e-af5a-c7d8e9f0a1b2";
const CONNECTION_ID = "e9f0a1b2-c3d4-4e5f-b06b-d8e9f0a1b2c3";
const PAGE_ACCOUNT_ID = "f0a1b2c3-d4e5-4f6a-817c-e9f0a1b2c3d4";
const IG_ACCOUNT_ID = "a1b2c3d4-e5f6-4a7b-928d-f0a1b2c3d4e5";
const USER_TOKEN = "facebook-user-token";
const PAGE_ID = "111122223333444";
const PAGE_TOKEN = "facebook-page-token";
const IG_ID = "17841400000000001";
const SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"];

const fn = await loadFunction("meta-connection-refresh", ENV);
const userCredential = await encryptToken(USER_TOKEN, ENCRYPTION_KEY);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Row): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const CLAIMS = { sub: USER_ID, email: "owner@example.test", role: "authenticated", aud: "authenticated", exp: 4102444800 };
const TOKEN = accessToken(CLAIMS);

function refreshRequest(body: unknown = { connection_id: CONNECTION_ID }, authorization: string | null = `Bearer ${TOKEN}`, method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Request(`${URL_BASE}/functions/v1/meta-connection-refresh`, { method, headers, body: method === "GET" ? undefined : text });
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

/** The Graph API's error answer. */
function graphError(status: number, code: number, message: string) {
  return () => Response.json({ error: { message, type: "OAuthException", code, fbtrace_id: "AbCdEfGh" } }, { status });
}

/** PostgREST's answer to a write asking for one object: the row, or 406 PGRST116 when none matched. */
function oneOrNone(row: Row | null): Response {
  if (row) return Response.json(row);
  return Response.json(
    { code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "JSON object requested, multiple (or no) rows returned" },
    { status: 406 },
  );
}

const noContent = () => new Response(null, { status: 204 });

function connectionRow(overrides: Row = {}): Row {
  return { id: CONNECTION_ID, user_id: USER_ID, team_id: null, allow_team_admin_publishing: false, status: "active", ...overrides };
}

const GRANTED = SCOPES.map((permission) => ({ permission, status: "granted" }));
const PAGE = {
  id: PAGE_ID,
  name: "Corner Bakery",
  access_token: PAGE_TOKEN,
  tasks: ["ANALYZE", "CREATE_CONTENT"],
  instagram_business_account: { id: IG_ID },
  picture: { data: { url: "https://scontent.example/page.jpg" } },
};

interface World {
  connection?: Route["respond"];
  team?: Route["respond"];
  member?: Route["respond"];
  credential?: Route["respond"];
  permissions?: Route["respond"];
  accounts?: Route["respond"];
  instagram?: Route["respond"];
  updateConnection?: Route["respond"];
  /** The update of one account by its platform; the revoke of unseen accounts is `revoke`. */
  updateAccount?: (platform: string) => Response;
  revoke?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  const graph = (path: string, respond: Route["respond"]): Route => ({ method: "GET", url: `${GRAPH}/${path}`, respond });
  return [
    signedIn,
    rest("GET", "meta_connections", world.connection ?? (() => Response.json([connectionRow()]))),
    rest("GET", "teams", world.team ?? (() => Response.json([{ owner_id: USER_ID }]))),
    rest("GET", "team_members", world.member ?? (() => Response.json([{ role: "admin", status: "active" }]))),
    rest(
      "GET",
      "meta_credentials",
      world.credential ?? (() => Response.json([{ token_ciphertext: userCredential.ciphertext, token_iv: userCredential.iv }])),
    ),
    graph("me/permissions", world.permissions ?? (() => Response.json({ data: GRANTED }))),
    graph("me/accounts", world.accounts ?? (() => Response.json({ data: [PAGE], paging: { cursors: { before: "QVFI", after: "QVFJ" } } }))),
    graph(
      IG_ID,
      world.instagram ??
        (() => Response.json({ id: IG_ID, username: "cornerbakery", name: "Corner Bakery IG", profile_picture_url: "https://scontent.example/ig.jpg" })),
    ),
    rest("PATCH", "meta_connections", world.updateConnection ?? noContent),
    rest("PATCH", "meta_accounts", (request) => {
      const params = new URL(request.url).searchParams;
      if (params.has("id")) return (world.revoke ?? noContent)(request);
      const platform = (params.get("platform") ?? "").replace(/^eq\./, "");
      const respond = world.updateAccount ?? ((p: string) => oneOrNone({ id: p === "instagram" ? IG_ACCOUNT_ID : PAGE_ACCOUNT_ID }));
      return respond(platform);
    }),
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

/** Checks the timestamp lies in [from, to] and puts NOW in its place. */
function stamped(row: Row, from: number, to: number): Row {
  const at = Date.parse(String(row["last_validated_at"]));
  assert(at >= from && at <= to, String(row["last_validated_at"]));
  return { ...row, last_validated_at: "NOW" };
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const LOAD = `GET ${REST}/meta_connections?select=id,user_id,team_id,allow_team_admin_publishing,status&id=eq.${CONNECTION_ID}`;
const TEAM = `GET ${REST}/teams?select=owner_id&id=eq.${TEAM_ID}`;
const MEMBER = `GET ${REST}/team_members?select=role,status&team_id=eq.${TEAM_ID}&user_id=eq.${USER_ID}`;
const READ_CREDENTIAL =
  `GET ${REST}/meta_credentials?select=token_ciphertext,token_iv&connection_id=eq.${CONNECTION_ID}&credential_kind=eq.facebook_user&meta_account_id=is.null`;
const PERMISSIONS = `GET ${GRAPH}/me/permissions`;
const ACCOUNTS = `GET ${GRAPH}/me/accounts?fields=id,name,access_token,tasks,instagram_business_account,picture{url}&limit=100`;
const INSTAGRAM = `GET ${GRAPH}/${IG_ID}?fields=id,username,name,profile_picture_url`;
const UPDATE_CONNECTION = `PATCH ${REST}/meta_connections?id=eq.${CONNECTION_ID}`;
const UPDATE_PAGE =
  `PATCH ${REST}/meta_accounts?connection_id=eq.${CONNECTION_ID}&platform=eq.facebook_page&external_account_id=eq.${PAGE_ID}&select=id`;
const UPDATE_IG = `PATCH ${REST}/meta_accounts?connection_id=eq.${CONNECTION_ID}&platform=eq.instagram&external_account_id=eq.${IG_ID}&select=id`;
const REVOKE_UNSEEN = (ids: string[]) =>
  `PATCH ${REST}/meta_accounts?connection_id=eq.${CONNECTION_ID}&id=not.in.(${ids.map((id) => `"${id}"`).join(",")})`;
const REFRESH = [READ_CREDENTIAL, PERMISSIONS, ACCOUNTS, UPDATE_CONNECTION, UPDATE_PAGE, INSTAGRAM, UPDATE_IG, REVOKE_UNSEEN([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID])];
const FAILED = { error: "Refresh failed" };

Deno.test("meta-connection-refresh: a preflight gets an empty answer with APP_URL as the allowed origin and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/meta-connection-refresh`, { method: "OPTIONS" }));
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

Deno.test("meta-connection-refresh: anything but POST is 405 and calls nothing", async () => {
  const { response, requests } = await fn.call(refreshRequest({}, `Bearer ${TOKEN}`, "GET"), routes());
  assertEquals(response.status, 405);
  assertEquals(await response.json(), { error: "Method not allowed" });
  assertEquals(requests, []);
});

Deno.test("meta-connection-refresh: without a Bearer token, with one that isn't a JWT, or one the auth server rejects, it is 401", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(refreshRequest(undefined, authorization), routes());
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
  const refused = await fn.call(refreshRequest(), [rejected, ...routes().slice(1)]);
  assertEquals(refused.response.status, 401);
  assertEquals(summary(refused.requests), [AUTH]);
  assertEquals([refused.requests[0]?.headers["authorization"], refused.requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("meta-connection-refresh: an expired token is 500 'Refresh failed', logging only its message", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(refreshRequest(undefined, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), FAILED);
  assertEquals(requests, []);
  assertEquals(logged(logs), [["error", "meta-connection-refresh: exception", "JWT has expired"]]);
});

Deno.test("meta-connection-refresh: a body that isn't JSON, or has no connection_id, is 400 after the auth check", async () => {
  for (const body of ["not json", {}]) {
    const { response, requests } = await fn.call(refreshRequest(body), routes());
    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: "connection_id required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("meta-connection-refresh: a connection that is missing or can't be read is 404", async () => {
  for (const connection of [() => Response.json([]), postgrestError("permission denied for table meta_connections")]) {
    const { response, requests } = await fn.call(refreshRequest(), routes({ connection }));
    assertEquals(response.status, 404);
    assertEquals(await response.json(), { error: "Not found" });
    assertEquals(summary(requests), [AUTH, LOAD]);
  }
});

Deno.test("meta-connection-refresh: anyone but the connection's manager is 403", async () => {
  const notOwner = () => Response.json([{ owner_id: OTHER_USER_ID }]);
  const cases: [World, string[]][] = [
    [{ connection: () => Response.json([connectionRow({ user_id: OTHER_USER_ID })]) }, []],
    [{ connection: () => Response.json([connectionRow({ team_id: TEAM_ID })]), team: notOwner }, [TEAM]],
    [{
      connection: () => Response.json([connectionRow({ team_id: TEAM_ID, allow_team_admin_publishing: true })]),
      team: notOwner,
      member: () => Response.json([{ role: "member", status: "active" }]),
    }, [TEAM, MEMBER]],
  ];
  for (const [world, checks] of cases) {
    const { response, requests } = await fn.call(refreshRequest(), routes(world));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Only the connection owner can refresh." });
    assertEquals(summary(requests), [AUTH, LOAD, ...checks]);
  }
});

Deno.test("meta-connection-refresh: the team's owner, or an active admin when admin publishing is on, may refresh", async () => {
  const cases: [World, string[]][] = [
    [{ connection: () => Response.json([connectionRow({ user_id: OTHER_USER_ID, team_id: TEAM_ID })]) }, [TEAM]],
    [{
      connection: () => Response.json([connectionRow({ user_id: OTHER_USER_ID, team_id: TEAM_ID, allow_team_admin_publishing: true })]),
      team: () => Response.json([{ owner_id: OTHER_USER_ID }]),
    }, [TEAM, MEMBER]],
  ];
  for (const [world, checks] of cases) {
    const { response, requests } = await fn.call(refreshRequest(), routes(world));
    assertEquals(response.status, 200);
    assertEquals(summary(requests), [AUTH, LOAD, ...checks, ...REFRESH]);
  }
});

Deno.test("meta-connection-refresh: a refresh writes the scopes, updates each listed account in place and revokes the rest", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(refreshRequest(), routes());
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), APP_URL);
  const text = await response.text();
  assertEquals(JSON.parse(text), { ok: true, reconnect_required: false });
  assertEquals(summary(requests), [AUTH, LOAD, ...REFRESH]);
  assertEquals(logs, []);
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE)).slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(
    requests.filter((r) => r.url.startsWith(GRAPH)).map((r) => r.headers["authorization"]),
    [`Bearer ${USER_TOKEN}`, `Bearer ${USER_TOKEN}`, `Bearer ${PAGE_TOKEN}`],
  );
  // The account updates ask for the updated row back as one object.
  assertEquals(requests.filter((r) => r.method === "PATCH" && r.url.includes("select=id")).map((r) => r.headers["accept"]), [
    "application/vnd.pgrst.object+json",
    "application/vnd.pgrst.object+json",
  ]);

  const patches = requests.filter((r) => r.method === "PATCH").map((r) => stamped(bodyOf(r), before, after));
  assertEquals(patches, [
    { granted_scopes: SCOPES, declined_scopes: [], status: "active", last_validated_at: "NOW" },
    {
      account_name: "Corner Bakery",
      profile_picture_url: "https://scontent.example/page.jpg",
      tasks: PAGE.tasks,
      can_publish: true,
      status: "active",
      last_validated_at: "NOW",
    },
    {
      account_name: "Corner Bakery IG",
      username: "cornerbakery",
      profile_picture_url: "https://scontent.example/ig.jpg",
      tasks: PAGE.tasks,
      can_publish: true,
      status: "active",
      last_validated_at: "NOW",
    },
    { status: "revoked", can_publish: false, is_selected: false, last_validated_at: "NOW" },
  ]);
  assert(!text.includes(USER_TOKEN) && !text.includes(PAGE_TOKEN));
});

Deno.test("meta-connection-refresh: a missing required scope saves reconnect_required and nothing able to publish", async () => {
  const permissions = () =>
    Response.json({ data: [...GRANTED.slice(1), { permission: "pages_show_list", status: "declined" }] });
  const { response, requests } = await fn.call(refreshRequest(), routes({ permissions }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, reconnect_required: true });
  const patches = requests.filter((r) => r.method === "PATCH").map((r) => bodyOf(r));
  assertEquals([patches[0]?.["granted_scopes"], patches[0]?.["declined_scopes"], patches[0]?.["status"]], [SCOPES.slice(1), ["pages_show_list"], "reconnect_required"]);
  assertEquals(patches.slice(1, 3).map((p) => p["can_publish"]), [false, false]);
});

Deno.test("meta-connection-refresh: the Instagram name falls back to its username, then 'Instagram', and a failed read updates it bare", async () => {
  const cases: [Route["respond"], unknown[]][] = [
    [() => Response.json({ id: IG_ID, username: "cornerbakery" }), ["cornerbakery", "cornerbakery", null]],
    [graphError(400, 100, "Unsupported get request."), ["Instagram", null, null]],
  ];
  for (const [instagram, expected] of cases) {
    const { requests } = await fn.call(refreshRequest(), routes({ instagram }));
    const ig = bodyOf(requests.find((r) => r.url.includes("platform=eq.instagram")));
    assertEquals([ig["account_name"], ig["username"], ig["profile_picture_url"]], expected);
  }
});

Deno.test("meta-connection-refresh: a listed account with no row is not counted as seen, and with none seen nothing is revoked", async () => {
  const igOnly = await fn.call(refreshRequest(), routes({ updateAccount: (platform) => oneOrNone(platform === "instagram" ? { id: IG_ACCOUNT_ID } : null) }));
  assertEquals(await igOnly.response.json(), { ok: true, reconnect_required: false });
  assertEquals(summary(igOnly.requests).at(-1), REVOKE_UNSEEN([IG_ACCOUNT_ID]));

  const none = await fn.call(refreshRequest(), routes({ updateAccount: () => oneOrNone(null) }));
  assertEquals(await none.response.json(), { ok: true, reconnect_required: false });
  assertEquals(summary(none.requests), [AUTH, LOAD, ...REFRESH.slice(0, -1)]);
});

Deno.test("meta-connection-refresh: failed connection and account writes are not checked and still answer ok", async () => {
  const denied = postgrestError("permission denied");
  const { response, requests, logs } = await fn.call(
    refreshRequest(),
    routes({ updateConnection: denied, updateAccount: () => denied(), revoke: denied }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, reconnect_required: false });
  // An account write that failed counts as not seen, so there is nothing to revoke against.
  assertEquals(summary(requests), [AUTH, LOAD, ...REFRESH.slice(0, -1)]);
  assertEquals(logs, []);
});

Deno.test("meta-connection-refresh: a failed revoke of the unseen accounts is not checked and still answers ok", async () => {
  const { response, requests, logs } = await fn.call(refreshRequest(), routes({ revoke: postgrestError("permission denied") }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, reconnect_required: false });
  assertEquals(summary(requests), [AUTH, LOAD, ...REFRESH]);
  assertEquals(bodyOf(requests.at(-1))["status"], "revoked");
  assertEquals(logs, []);
});

Deno.test("meta-connection-refresh: a failed Pages read writes the scopes and skips the accounts", async () => {
  const { response, requests } = await fn.call(refreshRequest(), routes({ accounts: graphError(500, 2, "Service temporarily unavailable") }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true, reconnect_required: false });
  assertEquals(summary(requests), [AUTH, LOAD, READ_CREDENTIAL, PERMISSIONS, ACCOUNTS, UPDATE_CONNECTION]);
});

Deno.test("meta-connection-refresh: when Meta refuses the permissions read the connection is marked reconnect_required", async () => {
  const before = Date.now();
  const { response, requests } = await fn.call(refreshRequest(), routes({ permissions: graphError(400, 190, "Error validating access token") }));
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { error: "Meta rejected the credential", reconnect_required: true });
  assertEquals(summary(requests), [AUTH, LOAD, READ_CREDENTIAL, PERMISSIONS, UPDATE_CONNECTION]);
  assertEquals(stamped(bodyOf(requests.at(-1)), before, after), { status: "reconnect_required", last_validated_at: "NOW" });
});

Deno.test("meta-connection-refresh: a failed, missing or unreadable credential stops the refresh before Meta is asked", async () => {
  const other = await encryptToken("other-token", ENCRYPTION_KEY);
  const cases: [Route["respond"], number, unknown, string[]][] = [
    [postgrestError("permission denied for table meta_credentials"), 500, { error: "Credential lookup failed" }, []],
    [() => Response.json([]), 409, { error: "Credentials missing; please reconnect" }, []],
    [
      () => Response.json([{ token_ciphertext: other.ciphertext, token_iv: userCredential.iv }]),
      409,
      { error: "Credential unreadable; please reconnect" },
      ["refresh: decrypt failed"],
    ],
  ];
  for (const [credential, status, body, logLines] of cases) {
    const { response, requests, logs } = await fn.call(refreshRequest(), routes({ credential }));
    assertEquals(response.status, status);
    assertEquals(await response.json(), body);
    assertEquals(summary(requests), [AUTH, LOAD, READ_CREDENTIAL]);
    assertEquals(logs.map((line) => line.args[0]), logLines);
  }
});

Deno.test("meta-connection-refresh: missing Meta settings are 500 'Refresh failed' before the credential is read", async () => {
  const unconfigured = await loadFunction("meta-connection-refresh", { ...ENV, META_TOKEN_ENCRYPTION_KEY: "" });
  const { response, requests, logs } = await unconfigured.call(refreshRequest(), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), FAILED);
  assertEquals(summary(requests), [AUTH, LOAD]);
  assertEquals(logged(logs), [["error", "meta-connection-refresh: exception", "Meta configuration missing: META_TOKEN_ENCRYPTION_KEY"]]);
});
