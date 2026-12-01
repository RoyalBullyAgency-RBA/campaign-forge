// Pins what create-team-invite-link does today: only a Bearer token whose
// claims the auth server accepts gets in; the body must carry a team_id; with
// the service role, the team must exist and the caller must own it or be an
// active admin of it. The newest pending generic invitation (no email) that
// hasn't expired is reused; without one, a new generic invitation with a fresh
// token, expiring in 30 days, is stored. The answer carries the token and an
// accept-invite link on SITE_URL, else the request's origin. The team's member
// limit isn't checked here, and a failed admin or link read counts as nothing
// found. The auth server and the database are faked at fetch, behind the real
// Supabase client.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  SITE_URL: "https://app.example",
};
const USER_ID = "c4d5e6f7-0819-42a3-84b5-e6f708192a3b";
const OWNER_ID = "d5e6f708-192a-43b4-95c6-f708192a3b4c";
const TEAM_ID = "e6f70819-2a3b-44c5-a6d7-08192a3b4c5d";
const LINK_TOKEN = "f708192a-3b4c-45d6-b7e8-192a3b4c5d6e";
const CORS_HEADERS = "authorization, x-client-info, apikey, content-type";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const fn = await loadFunction("create-team-invite-link", ENV);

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

function linkRequest(body: unknown = { team_id: TEAM_ID }, authorization: string | null = `Bearer ${TOKEN}`, origin: string | null = null) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  if (origin !== null) headers.set("Origin", origin);
  return new Request(`${URL_BASE}/functions/v1/create-team-invite-link`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** GoTrue's GET /auth/v1/user answer for a valid access token. */
const signedIn: Route = {
  method: "GET",
  url: `${URL_BASE}/auth/v1/user`,
  respond: () =>
    Response.json({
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
    }),
};

/** PostgREST's error body. */
function postgrestError(message: string, code = "42501", status = 400) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

const created = () => new Response(null, { status: 201 });

function rows(list: Row[]) {
  return () => Response.json(list);
}

const TEAM = { id: TEAM_ID, name: "Northwind Growth", owner_id: USER_ID, max_members: 5 };

interface World {
  team?: Row | null;
  teamRead?: Route["respond"];
  adminRead?: Route["respond"];
  /** The newest live generic invitation read. */
  linkRead?: Route["respond"];
  insert?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, table: string, respond: Route["respond"]): Route => ({
    method,
    url: `${URL_BASE}/rest/v1/${table}`,
    respond,
  });
  const team = world.team === undefined ? TEAM : world.team;
  return [
    signedIn,
    rest("GET", "teams", world.teamRead ?? rows(team ? [team] : [])),
    rest("GET", "team_members", world.adminRead ?? rows([])),
    rest("GET", "team_invitations", world.linkRead ?? rows([])),
    rest("POST", "team_invitations", world.insert ?? created),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function inserted(requests: RecordedRequest[]): unknown {
  return bodyOf(requests.find((r) => r.method === "POST" && new URL(r.url).pathname === "/rest/v1/team_invitations"));
}

/** One key of a JSON body, read without trusting its shape. */
function field(body: unknown, key: string): unknown {
  return typeof body === "object" && body !== null && key in body ? Reflect.get(body, key) : undefined;
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const READ_TEAM = `GET ${URL_BASE}/rest/v1/teams?select=id,name,owner_id,max_members&id=eq.${TEAM_ID}`;
const ADMIN_CHECK =
  `GET ${URL_BASE}/rest/v1/team_members?select=id&team_id=eq.${TEAM_ID}&user_id=eq.${USER_ID}&status=eq.active&role=eq.admin`;
const READ_TEAM_PATH = `GET ${URL_BASE}/rest/v1/teams`;
const LINK_READ_PATH = `GET ${URL_BASE}/rest/v1/team_invitations`;
const INSERT_INVITATION = `POST ${URL_BASE}/rest/v1/team_invitations`;

/** The live-link read with its time cut-off replaced by NOW, and that cut-off. */
function linkRead(requests: RecordedRequest[]): { query: string; cutoff: number } {
  const request = requests.find((r) => r.method === "GET" && new URL(r.url).pathname === "/rest/v1/team_invitations");
  const url = new URL(request?.url ?? URL_BASE);
  const cutoff = url.searchParams.get("expires_at") ?? "";
  url.searchParams.set("expires_at", "gt.NOW");
  return { query: decodeURIComponent(url.search), cutoff: Date.parse(cutoff.replace(/^gt\./, "")) };
}

Deno.test("create-team-invite-link: a preflight gets ok with the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/create-team-invite-link`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), CORS_HEADERS);
  assertEquals(requests, []);
});

Deno.test("create-team-invite-link: without a Bearer token, or with one that isn't a JWT, it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(linkRequest(undefined, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("create-team-invite-link: a token the auth server rejects is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(linkRequest(), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("create-team-invite-link: an expired token is 500 with getClaims' error, before the auth server is asked", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(linkRequest(undefined, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "JWT has expired" });
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "create-team-invite-link error:"]]);
});

Deno.test("create-team-invite-link: a body without team_id, or that isn't JSON, is 400 after the auth check", async () => {
  for (const body of [{}, { team_id: "" }, { team_id: null }, "not json"]) {
    const { response, requests } = await fn.call(linkRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "team_id is required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("create-team-invite-link: a JSON null body is 500 with the destructuring error", async () => {
  const destructureError = "Cannot destructure property 'team_id' of '(intermediate value)' as it is null.";
  const { response, requests, logs } = await fn.call(linkRequest("null"), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: destructureError });
  assertEquals(summary(requests), [AUTH]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "create-team-invite-link error:"]]);
});

Deno.test("create-team-invite-link: a failed team read is 500 with its message, and an unknown team is 404", async () => {
  const failed = await fn.call(linkRequest(), routes({ teamRead: postgrestError("permission denied for table teams") }));
  assertEquals(failed.response.status, 500);
  assertEquals(await failed.response.json(), { error: "permission denied for table teams" });
  assertEquals(summary(failed.requests), [AUTH, READ_TEAM]);

  const missing = await fn.call(linkRequest(), routes({ team: null }));
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "Team not found." });
  assertEquals(summary(missing.requests), [AUTH, READ_TEAM]);
});

Deno.test("create-team-invite-link: a caller who neither owns the team nor is an active admin of it is 403", async () => {
  const team = { ...TEAM, owner_id: OWNER_ID };
  for (const adminRead of [rows([]), postgrestError("permission denied for table team_members")]) {
    const { response, requests } = await fn.call(linkRequest(), routes({ team, adminRead }));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Not authorized to create invite links for this team." });
    assertEquals(summary(requests), [AUTH, READ_TEAM, ADMIN_CHECK]);
  }
});

Deno.test("create-team-invite-link: an active admin who doesn't own the team may create a link", async () => {
  const team = { ...TEAM, owner_id: OWNER_ID };
  const { response, requests } = await fn.call(linkRequest(), routes({ team, adminRead: rows([{ id: "membership-1" }]) }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(0, 3), [AUTH, READ_TEAM, ADMIN_CHECK]);
  assertEquals(summary(requests).length, 5);
});

Deno.test("create-team-invite-link: the newest live generic invitation is looked up with the service role", async () => {
  const before = Date.now();
  const { requests } = await fn.call(linkRequest(), routes());
  const after = Date.now();
  assertEquals(summary(requests).map((line) => line.split("?")[0]), [AUTH, READ_TEAM_PATH, LINK_READ_PATH, INSERT_INVITATION]);
  const { query, cutoff } = linkRead(requests);
  assertEquals(query, `?select=token,expires_at&team_id=eq.${TEAM_ID}&email=is.null&status=eq.pending&expires_at=gt.NOW&order=created_at.desc&limit=1`);
  assert(cutoff >= before && cutoff <= after);
  for (const request of requests.slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
});

Deno.test("create-team-invite-link: a live generic invitation is reused and nothing is stored", async () => {
  const { response, requests, logs } = await fn.call(
    linkRequest(),
    routes({ linkRead: rows([{ token: LINK_TOKEN, expires_at: "2099-01-01T00:00:00.000Z" }]) }),
  );
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await response.json(), {
    success: true,
    invite_url: `https://app.example/accept-invite?token=${LINK_TOKEN}`,
    token: LINK_TOKEN,
  });
  assertEquals(summary(requests).map((line) => line.split("?")[0]), [AUTH, READ_TEAM_PATH, LINK_READ_PATH]);
  assertEquals(logs, []);
});

Deno.test("create-team-invite-link: without a live link a generic invitation is stored for 30 days", async () => {
  const before = Date.now();
  const { response, requests } = await fn.call(linkRequest(), routes());
  const after = Date.now();
  assertEquals(response.status, 200);
  const invitation = inserted(requests);
  const token = field(invitation, "token");
  assert(typeof token === "string");
  assertMatch(token, UUID);
  const expiresAt = Date.parse(String(field(invitation, "expires_at")));
  assert(expiresAt >= before + THIRTY_DAYS_MS && expiresAt <= after + THIRTY_DAYS_MS);
  assertEquals(invitation, {
    team_id: TEAM_ID,
    email: null,
    token,
    invited_by: USER_ID,
    status: "pending",
    expires_at: new Date(expiresAt).toISOString(),
  });
  assertEquals(await response.json(), { success: true, invite_url: `https://app.example/accept-invite?token=${token}`, token });
});

Deno.test("create-team-invite-link: a failed link read counts as no link and stores a new one", async () => {
  const { response, requests } = await fn.call(linkRequest(), routes({ linkRead: postgrestError("permission denied") }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).at(-1), INSERT_INVITATION);
});

Deno.test("create-team-invite-link: a full team still gets a link", async () => {
  const { response, requests } = await fn.call(linkRequest(), routes({ team: { ...TEAM, max_members: 0 } }));
  assertEquals(response.status, 200);
  assertEquals(requests.some((r) => r.method === "HEAD"), false);
});

Deno.test("create-team-invite-link: a failed insert is 500 with its message", async () => {
  const insert = postgrestError('new row violates row-level security policy for table "team_invitations"');
  const { response } = await fn.call(linkRequest(), routes({ insert }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: 'new row violates row-level security policy for table "team_invitations"' });
});

Deno.test("create-team-invite-link: without SITE_URL the link is on the request's origin, and without either it is relative", async () => {
  const noSite = await loadFunction("create-team-invite-link", { ...ENV, SITE_URL: "" });
  const linkRead = rows([{ token: LINK_TOKEN, expires_at: "2099-01-01T00:00:00.000Z" }]);
  const fromOrigin = await noSite.call(linkRequest(undefined, `Bearer ${TOKEN}`, "https://preview.example"), routes({ linkRead }));
  assertEquals(field(await fromOrigin.response.json(), "invite_url"), `https://preview.example/accept-invite?token=${LINK_TOKEN}`);
  const bare = await noSite.call(linkRequest(), routes({ linkRead }));
  assertEquals(field(await bare.response.json(), "invite_url"), `/accept-invite?token=${LINK_TOKEN}`);
});

Deno.test("create-team-invite-link: SITE_URL wins over the request's origin", async () => {
  const linkRead = rows([{ token: LINK_TOKEN, expires_at: "2099-01-01T00:00:00.000Z" }]);
  const { response } = await fn.call(linkRequest(undefined, `Bearer ${TOKEN}`, "https://preview.example"), routes({ linkRead }));
  assertEquals(field(await response.json(), "invite_url"), `https://app.example/accept-invite?token=${LINK_TOKEN}`);
});

Deno.test("create-team-invite-link: a database that can't be reached is 500 with fetch's error", async () => {
  const unreachable = () => Promise.reject(new TypeError("error sending request"));
  const { response } = await fn.call(linkRequest(), [signedIn, { method: "GET", url: `${URL_BASE}/rest/v1/teams`, respond: unreachable }]);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "TypeError: error sending request" });
});
