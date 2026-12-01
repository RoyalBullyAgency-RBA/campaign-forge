// Pins what meta-oauth-start does today: a preflight gets CORS headers whose
// origin is APP_URL, anything but POST is 405, and only a Bearer token whose
// claims the auth server accepts, with a sub, gets in. The body is optional: a
// team_id makes the caller prove team ownership with the service role, and a
// return_path is kept only when it is one of the allowed settings paths. A
// fresh random state is stored only as its SHA-256, with the caller, team,
// return path and a ten-minute expiry, and the answer is Meta's OAuth dialog
// URL carrying that state, with the classic scopes or the Business Login
// config. Missing Meta settings and thrown errors are 500 "not configured".
// The auth server and the database are faked at fetch, behind the real
// Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const APP_URL = "https://app.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  META_APP_ID: "meta-app-id",
  META_APP_SECRET: "meta-app-secret",
  META_OAUTH_REDIRECT_URI: `${APP_URL}/meta/callback`,
  APP_URL,
  // The same key as the other Meta tests: metaCrypto keeps the first key it imports.
  META_TOKEN_ENCRYPTION_KEY: btoa("0123456789abcdef0123456789abcdef"),
  META_GRAPH_API_VERSION: "v21.0",
};
const USER_ID = "3b4c5d6e-7f80-4912-a345-d6e7f8a9b0c1";
const TEAM_ID = "4c5d6e7f-8091-4a23-b456-e7f8a9b0c1d2";
const SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish";

const fn = await loadFunction("meta-oauth-start", ENV);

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

function startRequest(body?: string, authorization: string | null = `Bearer ${TOKEN}`, method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/meta-oauth-start`, { method, headers, body: body ?? null });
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

interface World {
  team?: Route["respond"];
  insert?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  return [
    signedIn,
    { method: "GET", url: `${URL_BASE}/rest/v1/teams`, respond: world.team ?? (() => Response.json([{ owner_id: USER_ID }])) },
    // PostgREST answers an insert without a select with an empty 201.
    { method: "POST", url: `${URL_BASE}/rest/v1/meta_oauth_states`, respond: world.insert ?? (() => new Response(null, { status: 201 })) },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function logged(logs: { level: string; args: unknown[] }[]) {
  return logs.map((line) => [line.level, ...line.args]);
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

function insertedState(requests: RecordedRequest[]): Row {
  const insert = requests.find((r) => r.url.endsWith("/meta_oauth_states"));
  const body: unknown = JSON.parse(insert?.body ?? "null");
  if (!isRecord(body)) throw new Error("no state insert");
  return body;
}

async function authorizationUrl(response: Response): Promise<URL> {
  const body: unknown = await response.json();
  if (!isRecord(body) || typeof body["authorization_url"] !== "string") throw new Error(`no authorization_url in ${JSON.stringify(body)}`);
  return new URL(body["authorization_url"]);
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const TEAM = `GET ${URL_BASE}/rest/v1/teams?select=owner_id&id=eq.${TEAM_ID}`;
const INSERT = `POST ${URL_BASE}/rest/v1/meta_oauth_states`;
const NOT_CONFIGURED = { error: "Meta connection is not configured. Contact support." };

Deno.test("meta-oauth-start: a preflight gets an empty answer with APP_URL as the allowed origin and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/meta-oauth-start`, { method: "OPTIONS" }));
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

Deno.test("meta-oauth-start: without APP_URL the allowed origin is *", async () => {
  const open = await loadFunction("meta-oauth-start", { ...ENV, APP_URL: "" });
  const preflight = await open.call(new Request(`${URL_BASE}/functions/v1/meta-oauth-start`, { method: "OPTIONS" }));
  // `?? "*"` keeps an empty APP_URL as it is.
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Origin"), "");
  const withoutAppUrl = Object.fromEntries(Object.entries(ENV).filter(([name]) => name !== "APP_URL"));
  const unset = await loadFunction("meta-oauth-start", withoutAppUrl);
  const answer = await unset.call(new Request(`${URL_BASE}/functions/v1/meta-oauth-start`, { method: "OPTIONS" }));
  assertEquals(answer.response.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("meta-oauth-start: anything but POST is 405 and calls nothing", async () => {
  for (const method of ["GET", "PUT", "DELETE"]) {
    const { response, requests } = await fn.call(startRequest(undefined, `Bearer ${TOKEN}`, method), routes());
    assertEquals(response.status, 405, method);
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(response.headers.get("Access-Control-Allow-Origin"), APP_URL);
    assertEquals(await response.json(), { error: "Method not allowed" });
    assertEquals(requests, []);
  }
});

Deno.test("meta-oauth-start: without a Bearer token, or with one that isn't a JWT, it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(startRequest("{}", authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("meta-oauth-start: a token the auth server rejects is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(startRequest("{}"), [rejected, ...routes().slice(1)]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("meta-oauth-start: an expired token is 500 'not configured', logging only its message", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(startRequest("{}", `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), NOT_CONFIGURED);
  assertEquals(requests, []);
  assertEquals(logged(logs), [["error", "meta-oauth-start: exception", "JWT has expired"]]);
});

Deno.test("meta-oauth-start: a personal start stores the state's hash and answers Meta's dialog URL with that state", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(startRequest("{}"), routes());
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), APP_URL);
  const url = await authorizationUrl(response);
  assertEquals(url.origin + url.pathname, "https://www.facebook.com/v21.0/dialog/oauth");
  const state = url.searchParams.get("state") ?? "";
  assertEquals(Object.fromEntries(url.searchParams), {
    client_id: "meta-app-id",
    redirect_uri: `${APP_URL}/meta/callback`,
    state,
    response_type: "code",
    scope: SCOPES,
    auth_type: "rerequest",
  });
  // 32 random bytes, base64url without padding.
  assert(/^[A-Za-z0-9_-]{43}$/.test(state), state);

  assertEquals(summary(requests), [AUTH, INSERT]);
  assertEquals([requests[1]?.headers["authorization"], requests[1]?.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  const inserted = insertedState(requests);
  assertEquals(Object.keys(inserted), ["state_hash", "user_id", "team_id", "return_path", "expires_at"]);
  assertEquals(inserted["state_hash"], await sha256Hex(state));
  assertEquals([inserted["user_id"], inserted["team_id"], inserted["return_path"]], [USER_ID, null, "/settings"]);
  const expiresAt = Date.parse(String(inserted["expires_at"]));
  assert(expiresAt >= before + 600_000 && expiresAt <= after + 600_000, String(inserted["expires_at"]));
  assertEquals(logs, []);
});

Deno.test("meta-oauth-start: every start gets a new state", async () => {
  const first = await authorizationUrl((await fn.call(startRequest("{}"), routes())).response);
  const second = await authorizationUrl((await fn.call(startRequest("{}"), routes())).response);
  assert(first.searchParams.get("state") !== second.searchParams.get("state"));
});

Deno.test("meta-oauth-start: no body, or one that isn't JSON, starts a personal connection", async () => {
  for (const body of [undefined, "not json"]) {
    const { response, requests } = await fn.call(startRequest(body), routes());
    assertEquals(response.status, 200, String(body));
    assertEquals(summary(requests), [AUTH, INSERT]);
    assertEquals([insertedState(requests)["team_id"], insertedState(requests)["return_path"]], [null, "/settings"]);
  }
});

Deno.test("meta-oauth-start: an allowed return path is kept with its query, and any other becomes /settings", async () => {
  const cases: [unknown, string][] = [
    ["/settings/integrations", "/settings/integrations"],
    ["/settings?tab=meta#top", "/settings?tab=meta#top"],
    ["/dashboard", "/settings"],
    ["https://evil.example/settings", "/settings"],
    ["//evil.example", "/settings"],
    ["/settings/../admin", "/settings"],
    [42, "/settings"],
  ];
  for (const [returnPath, stored] of cases) {
    const { response, requests } = await fn.call(startRequest(JSON.stringify({ return_path: returnPath })), routes());
    assertEquals(response.status, 200, String(returnPath));
    assertEquals(insertedState(requests)["return_path"], stored, String(returnPath));
  }
});

Deno.test("meta-oauth-start: a team start is allowed for the team's owner and stores the team", async () => {
  const { response, requests } = await fn.call(startRequest(JSON.stringify({ team_id: TEAM_ID })), routes());
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, TEAM, INSERT]);
  assertEquals(requests[1]?.headers["authorization"], "Bearer service-role-key");
  assertEquals(insertedState(requests)["team_id"], TEAM_ID);
});

Deno.test("meta-oauth-start: a team start by anyone but the owner, or for a team that can't be read, is 403 and stores nothing", async () => {
  const teams: Route["respond"][] = [
    () => Response.json([{ owner_id: "5d6e7f80-91a2-4b34-c567-f8a9b0c1d2e3" }]),
    () => Response.json([]),
    () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied for table teams" }, { status: 403 }),
  ];
  for (const team of teams) {
    const { response, requests } = await fn.call(startRequest(JSON.stringify({ team_id: TEAM_ID })), routes({ team }));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Only the team owner can connect Meta for a team workspace" });
    assertEquals(summary(requests), [AUTH, TEAM]);
  }
});

Deno.test("meta-oauth-start: with META_LOGIN_CONFIG_ID the dialog asks for that config instead of scopes", async () => {
  const business = await loadFunction("meta-oauth-start", { ...ENV, META_LOGIN_CONFIG_ID: "login-config-id" });
  const { response } = await business.call(startRequest("{}"), routes());
  assertEquals(response.status, 200);
  const url = await authorizationUrl(response);
  assertEquals(Object.fromEntries(url.searchParams), {
    client_id: "meta-app-id",
    redirect_uri: `${APP_URL}/meta/callback`,
    state: url.searchParams.get("state") ?? "",
    response_type: "code",
    config_id: "login-config-id",
  });
});

Deno.test("meta-oauth-start: missing Meta settings are 500 'not configured' before any state is stored", async () => {
  const unconfigured = await loadFunction("meta-oauth-start", { ...ENV, META_APP_SECRET: "", META_TOKEN_ENCRYPTION_KEY: "" });
  const { response, requests, logs } = await unconfigured.call(startRequest("{}"), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), NOT_CONFIGURED);
  assertEquals(summary(requests), [AUTH]);
  assertEquals(logged(logs), [[
    "error",
    "meta-oauth-start: exception",
    "Meta configuration missing: META_APP_SECRET, META_TOKEN_ENCRYPTION_KEY",
  ]]);
});

Deno.test("meta-oauth-start: a failed state insert is 500 asking to try again, and is logged", async () => {
  const insert = () =>
    Response.json({ code: "23505", details: null, hint: null, message: "duplicate key value violates unique constraint" }, { status: 409 });
  const { response, requests, logs } = await fn.call(startRequest("{}"), routes({ insert }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Could not start Meta connection. Please try again." });
  assertEquals(summary(requests), [AUTH, INSERT]);
  assertEquals(logged(logs), [["error", "oauth-start: state insert failed", "duplicate key value violates unique constraint"]]);
});
