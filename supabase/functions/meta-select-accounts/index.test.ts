// Pins what meta-select-accounts does today: a preflight gets CORS headers
// whose origin is APP_URL, anything but POST is 405, and only a Bearer token
// whose claims the auth server accepts, with a sub, gets in; there is no
// try/catch, so a thrown error is the runtime's plain 500. A body without
// connection_id is 400, a connection that can't be read is 404, and only its
// manager may change it: the owner of a personal connection, the team's owner,
// or an active team admin when admin publishing is allowed. Only the team's
// owner may change the admin-publishing flag, which a personal connection
// ignores. Each selection of an account of the connection is written in turn,
// unknown accounts are skipped, and selecting one that can't publish or isn't
// active is 400, after the selections before it were written. Failed writes are
// not checked. The auth server and the database are faked at fetch, behind the
// real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const APP_URL = "https://app.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  APP_URL,
};
const USER_ID = "d6e7f8a9-b0c1-4d2e-a3f4-c5d6e7f8a9b0";
const OTHER_USER_ID = "e7f8a9b0-c1d2-4e3f-b4a5-d6e7f8a9b0c1";
const TEAM_ID = "f8a9b0c1-d2e3-4f4a-85b6-e7f8a9b0c1d2";
const CONNECTION_ID = "a9b0c1d2-e3f4-4a5b-96c7-f8a9b0c1d2e3";
const PAGE_ACCOUNT_ID = "b0c1d2e3-f4a5-4b6c-a7d8-a9b0c1d2e3f4";
const IG_ACCOUNT_ID = "c1d2e3f4-a5b6-4c7d-b8e9-b0c1d2e3f4a5";

const fn = await loadFunction("meta-select-accounts", ENV);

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

function selectRequest(body: unknown, authorization: string | null = `Bearer ${TOKEN}`, method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Request(`${URL_BASE}/functions/v1/meta-select-accounts`, { method, headers, body: method === "GET" ? undefined : text });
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

const noContent = () => new Response(null, { status: 204 });

function connectionRow(overrides: Row = {}): Row {
  return { id: CONNECTION_ID, user_id: USER_ID, team_id: null, allow_team_admin_publishing: false, status: "active", ...overrides };
}

const ACCOUNT_ROWS = [
  { id: PAGE_ACCOUNT_ID, can_publish: true, status: "active" },
  { id: IG_ACCOUNT_ID, can_publish: true, status: "active" },
];

interface World {
  connection?: Route["respond"];
  team?: Route["respond"];
  member?: Route["respond"];
  updateConnection?: Route["respond"];
  accounts?: Route["respond"];
  updateAccount?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  return [
    signedIn,
    rest("GET", "meta_connections", world.connection ?? (() => Response.json([connectionRow()]))),
    rest("GET", "teams", world.team ?? (() => Response.json([{ owner_id: USER_ID }]))),
    rest("GET", "team_members", world.member ?? (() => Response.json([{ role: "admin", status: "active" }]))),
    rest("PATCH", "meta_connections", world.updateConnection ?? noContent),
    rest("GET", "meta_accounts", world.accounts ?? (() => Response.json(ACCOUNT_ROWS))),
    rest("PATCH", "meta_accounts", world.updateAccount ?? noContent),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const LOAD = `GET ${REST}/meta_connections?select=id,user_id,team_id,allow_team_admin_publishing,status&id=eq.${CONNECTION_ID}`;
const TEAM = `GET ${REST}/teams?select=owner_id&id=eq.${TEAM_ID}`;
const MEMBER = `GET ${REST}/team_members?select=role,status&team_id=eq.${TEAM_ID}&user_id=eq.${USER_ID}`;
const SET_FLAG = `PATCH ${REST}/meta_connections?id=eq.${CONNECTION_ID}`;
const READ_ACCOUNTS = (ids: string[]) =>
  `GET ${REST}/meta_accounts?select=id,can_publish,status&connection_id=eq.${CONNECTION_ID}&id=in.(${ids.join(",")})`;
const SELECT = (id: string) => `PATCH ${REST}/meta_accounts?id=eq.${id}&connection_id=eq.${CONNECTION_ID}`;

const SELECTIONS = [
  { account_id: PAGE_ACCOUNT_ID, is_selected: true },
  { account_id: IG_ACCOUNT_ID, is_selected: false },
];

Deno.test("meta-select-accounts: a preflight gets an empty answer with APP_URL as the allowed origin and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/meta-select-accounts`, { method: "OPTIONS" }));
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

Deno.test("meta-select-accounts: anything but POST is 405 and calls nothing", async () => {
  for (const method of ["GET", "PUT"]) {
    const { response, requests } = await fn.call(selectRequest({}, `Bearer ${TOKEN}`, method), routes());
    assertEquals(response.status, 405);
    assertEquals(await response.json(), { error: "Method not allowed" });
    assertEquals(requests, []);
  }
});

Deno.test("meta-select-accounts: without a Bearer token, with one that isn't a JWT, or one the auth server rejects, it is 401", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID }, authorization), routes());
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
  const refused = await fn.call(selectRequest({ connection_id: CONNECTION_ID }), [rejected, ...routes().slice(1)]);
  assertEquals(refused.response.status, 401);
  assertEquals(await refused.response.json(), { error: "Unauthorized" });
  assertEquals(summary(refused.requests), [AUTH]);
  assertEquals([refused.requests[0]?.headers["authorization"], refused.requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("meta-select-accounts: an expired token throws, which the runtime answers with a plain 500", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(selectRequest({ connection_id: CONNECTION_ID }, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Internal Server Error");
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0] instanceof Error ? line.args[0].message : line.args[0]]), [["error", "JWT has expired"]]);
});

Deno.test("meta-select-accounts: a body that isn't JSON, or has no connection_id, is 400 after the auth check", async () => {
  for (const body of ["not json", {}, { connection_id: "" }]) {
    const { response, requests } = await fn.call(selectRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "connection_id required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("meta-select-accounts: a connection that is missing or can't be read is 404", async () => {
  for (const connection of [() => Response.json([]), postgrestError("permission denied for table meta_connections")]) {
    const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections: SELECTIONS }), routes({ connection }));
    assertEquals(response.status, 404);
    assertEquals(await response.json(), { error: "Not found" });
    assertEquals(summary(requests), [AUTH, LOAD]);
  }
});

Deno.test("meta-select-accounts: the owner of a personal connection writes each selection in turn", async () => {
  const { response, requests, logs } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections: SELECTIONS }), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), APP_URL);
  assertEquals(await response.json(), { ok: true });
  assertEquals(summary(requests), [AUTH, LOAD, READ_ACCOUNTS([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID]), SELECT(PAGE_ACCOUNT_ID), SELECT(IG_ACCOUNT_ID)]);
  for (const request of requests.slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  assertEquals(requests.slice(3).map((r) => r.body), [JSON.stringify({ is_selected: true }), JSON.stringify({ is_selected: false })]);
  assertEquals(logs, []);
});

Deno.test("meta-select-accounts: someone else's personal connection is 403 and nothing is written", async () => {
  const connection = () => Response.json([connectionRow({ user_id: OTHER_USER_ID })]);
  const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections: SELECTIONS }), routes({ connection }));
  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: "Forbidden" });
  assertEquals(summary(requests), [AUTH, LOAD]);
});

Deno.test("meta-select-accounts: on a team connection the owner, or an active admin when admin publishing is on, may select", async () => {
  const team = (owner: string) => () => Response.json([{ owner_id: owner }]);
  const cases: [World, string[]][] = [
    [{ connection: () => Response.json([connectionRow({ user_id: OTHER_USER_ID, team_id: TEAM_ID })]) }, [TEAM]],
    [{
      connection: () => Response.json([connectionRow({ user_id: OTHER_USER_ID, team_id: TEAM_ID, allow_team_admin_publishing: true })]),
      team: team(OTHER_USER_ID),
    }, [TEAM, MEMBER]],
  ];
  for (const [world, checks] of cases) {
    const selections = [{ account_id: PAGE_ACCOUNT_ID, is_selected: true }];
    const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections }), routes(world));
    assertEquals(response.status, 200);
    assertEquals(summary(requests), [AUTH, LOAD, ...checks, READ_ACCOUNTS([PAGE_ACCOUNT_ID]), SELECT(PAGE_ACCOUNT_ID)]);
  }
});

Deno.test("meta-select-accounts: on a team connection anyone else is 403", async () => {
  const notOwner = () => Response.json([{ owner_id: OTHER_USER_ID }]);
  const cases: [World, string[]][] = [
    // Admin publishing is off: the membership isn't even read.
    [{ connection: () => Response.json([connectionRow({ team_id: TEAM_ID })]), team: notOwner }, [TEAM]],
    [{ connection: () => Response.json([connectionRow({ team_id: TEAM_ID, allow_team_admin_publishing: true })]), team: notOwner, member: () => Response.json([{ role: "member", status: "active" }]) }, [TEAM, MEMBER]],
    [{ connection: () => Response.json([connectionRow({ team_id: TEAM_ID, allow_team_admin_publishing: true })]), team: notOwner, member: () => Response.json([{ role: "admin", status: "pending" }]) }, [TEAM, MEMBER]],
    [{ connection: () => Response.json([connectionRow({ team_id: TEAM_ID, allow_team_admin_publishing: true })]), team: () => Response.json([]), member: () => Response.json([]) }, [TEAM, MEMBER]],
  ];
  for (const [world, checks] of cases) {
    const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections: SELECTIONS }), routes(world));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Forbidden" });
    assertEquals(summary(requests), [AUTH, LOAD, ...checks]);
  }
});

Deno.test("meta-select-accounts: the team's owner sets the admin-publishing flag, read again before it is written", async () => {
  const connection = () => Response.json([connectionRow({ team_id: TEAM_ID })]);
  const { response, requests } = await fn.call(
    selectRequest({ connection_id: CONNECTION_ID, allow_team_admin_publishing: true }),
    routes({ connection }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true });
  assertEquals(summary(requests), [AUTH, LOAD, TEAM, TEAM, SET_FLAG]);
  assertEquals(requests.at(-1)?.body, JSON.stringify({ allow_team_admin_publishing: true }));
});

Deno.test("meta-select-accounts: a team admin may select but not change the admin-publishing flag", async () => {
  const world: World = {
    connection: () => Response.json([connectionRow({ user_id: OTHER_USER_ID, team_id: TEAM_ID, allow_team_admin_publishing: true })]),
    team: () => Response.json([{ owner_id: OTHER_USER_ID }]),
  };
  const { response, requests } = await fn.call(
    selectRequest({ connection_id: CONNECTION_ID, allow_team_admin_publishing: false, selections: SELECTIONS }),
    routes(world),
  );
  assertEquals(response.status, 403);
  assertEquals(await response.json(), { error: "Only the team owner can change the admin-publishing flag" });
  assertEquals(summary(requests), [AUTH, LOAD, TEAM, MEMBER, TEAM]);
});

Deno.test("meta-select-accounts: a personal connection ignores the flag, and a flag that isn't a boolean is ignored", async () => {
  const personal = await fn.call(selectRequest({ connection_id: CONNECTION_ID, allow_team_admin_publishing: true }), routes());
  assertEquals(personal.response.status, 200);
  assertEquals(summary(personal.requests), [AUTH, LOAD]);

  const connection = () => Response.json([connectionRow({ team_id: TEAM_ID })]);
  const notBoolean = await fn.call(selectRequest({ connection_id: CONNECTION_ID, allow_team_admin_publishing: "yes" }), routes({ connection }));
  assertEquals(notBoolean.response.status, 200);
  assertEquals(summary(notBoolean.requests), [AUTH, LOAD, TEAM]);
});

Deno.test("meta-select-accounts: a failed flag or selection write is not checked and still answers ok", async () => {
  const connection = () => Response.json([connectionRow({ team_id: TEAM_ID })]);
  const denied = postgrestError("permission denied");
  const { response, requests } = await fn.call(
    selectRequest({ connection_id: CONNECTION_ID, allow_team_admin_publishing: true, selections: SELECTIONS }),
    routes({ connection, updateConnection: denied, updateAccount: denied }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true });
  assertEquals(summary(requests), [
    AUTH,
    LOAD,
    TEAM,
    TEAM,
    SET_FLAG,
    READ_ACCOUNTS([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID]),
    SELECT(PAGE_ACCOUNT_ID),
    SELECT(IG_ACCOUNT_ID),
  ]);
});

Deno.test("meta-select-accounts: a failed accounts read is 500 'Selection failed'", async () => {
  const { response, requests } = await fn.call(
    selectRequest({ connection_id: CONNECTION_ID, selections: SELECTIONS }),
    routes({ accounts: postgrestError("permission denied for table meta_accounts") }),
  );
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Selection failed" });
  assertEquals(summary(requests), [AUTH, LOAD, READ_ACCOUNTS([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID])]);
});

Deno.test("meta-select-accounts: an account not on the connection is skipped", async () => {
  const accounts = () => Response.json([ACCOUNT_ROWS[1]]);
  const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections: SELECTIONS }), routes({ accounts }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(3), [SELECT(IG_ACCOUNT_ID)]);
});

Deno.test("meta-select-accounts: selecting an account that can't publish or isn't active is 400, after the selections before it are written", async () => {
  const blocked = [
    { id: IG_ACCOUNT_ID, can_publish: false, status: "active" },
    { id: IG_ACCOUNT_ID, can_publish: true, status: "revoked" },
  ];
  for (const row of blocked) {
    const accounts = () => Response.json([ACCOUNT_ROWS[0], row]);
    const selections = [{ account_id: PAGE_ACCOUNT_ID, is_selected: false }, { account_id: IG_ACCOUNT_ID, is_selected: true }];
    const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections }), routes({ accounts }));
    assertEquals(response.status, 400);
    assertEquals(await response.json(), { error: "Cannot select an account without publish capability" });
    assertEquals(summary(requests).slice(2), [READ_ACCOUNTS([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID]), SELECT(PAGE_ACCOUNT_ID)]);
  }
});

Deno.test("meta-select-accounts: an account that can't publish may still be deselected", async () => {
  const accounts = () => Response.json([{ id: PAGE_ACCOUNT_ID, can_publish: false, status: "revoked" }]);
  const selections = [{ account_id: PAGE_ACCOUNT_ID, is_selected: false }];
  const { response, requests } = await fn.call(selectRequest({ connection_id: CONNECTION_ID, selections }), routes({ accounts }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(3), [SELECT(PAGE_ACCOUNT_ID)]);
});
