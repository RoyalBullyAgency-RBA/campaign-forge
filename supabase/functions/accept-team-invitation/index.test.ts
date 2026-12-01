// Pins what accept-team-invitation does today: only a Bearer token whose
// claims the auth server accepts gets in, and the caller's email comes from
// those claims; the body must carry a token; the invitation, read by token
// with the service role, must be pending, not expired (an expired one is
// marked expired) and, when it names an email, sent to the caller's; the team
// must exist and have room; the caller becomes an active member (a duplicate
// membership is fine), an email-locked invitation is marked accepted, the
// team becomes the caller's active team when they have none, and the owner
// gets a member_joined notification. Failed updates, a failed profile read
// and a failed notification are ignored. The auth server and the database are
// faked at fetch, behind the real Supabase client.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "1c2d3e4f-5a6b-47c8-9d0e-1f2a3b4c5d6e";
const OWNER_ID = "2d3e4f5a-6b7c-48d9-8e1f-2a3b4c5d6e7f";
const INVITER_ID = "3e4f5a6b-7c8d-49e0-9f2a-3b4c5d6e7f80";
const TEAM_ID = "4f5a6b7c-8d9e-4af1-a03b-4c5d6e7f8091";
const INVITATION_ID = "5a6b7c8d-9e0f-4b02-b14c-5d6e7f8091a2";
const INVITE_TOKEN = "6b7c8d9e-0f1a-4c13-825d-6e7f8091a2b3";
const EMAIL = "member@example.test";
const CORS_HEADERS = "authorization, x-client-info, apikey, content-type";

const fn = await loadFunction("accept-team-invitation", ENV);

type Row = Record<string, unknown>;

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Row): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const CLAIMS = { sub: USER_ID, email: EMAIL, role: "authenticated", aud: "authenticated", exp: 4102444800 };
const TOKEN = accessToken(CLAIMS);

function acceptRequest(body: unknown = { token: INVITE_TOKEN }, authorization: string | null = `Bearer ${TOKEN}`) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/accept-team-invitation`, {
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
      email: EMAIL,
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

/** PostgREST's answer to a head request counting `count` rows. */
function counted(count: number) {
  return () =>
    new Response(null, { status: 200, headers: { "Content-Range": count === 0 ? "*/0" : `0-${String(count - 1)}/${String(count)}` } });
}

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });

function invitationRow(row: Row = {}): Row {
  return {
    id: INVITATION_ID,
    team_id: TEAM_ID,
    email: EMAIL,
    status: "pending",
    expires_at: "2099-01-01T00:00:00.000Z",
    invited_by: INVITER_ID,
    token: INVITE_TOKEN,
    ...row,
  };
}

const TEAM = { id: TEAM_ID, name: "Northwind Growth", owner_id: OWNER_ID, max_members: 5 };
const PROFILE = { active_team_id: null, full_name: "Robin Vale", email: EMAIL };

interface World {
  /** The invitation the token finds, null for none. */
  invitation?: Row | null;
  invitationRead?: Route["respond"];
  team?: Row | null;
  teamRead?: Route["respond"];
  memberCount?: Route["respond"];
  memberInsert?: Route["respond"];
  invitationUpdate?: Route["respond"];
  profile?: Row | null;
  profileRead?: Route["respond"];
  profileUpdate?: Route["respond"];
  notification?: Route["respond"];
}

function one(row: Row | null) {
  return () => Response.json(row ? [row] : []);
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, table: string, respond: Route["respond"]): Route => ({
    method,
    url: `${URL_BASE}/rest/v1/${table}`,
    respond,
  });
  return [
    signedIn,
    rest("GET", "team_invitations", world.invitationRead ?? one(world.invitation === undefined ? invitationRow() : world.invitation)),
    rest("PATCH", "team_invitations", world.invitationUpdate ?? noContent),
    rest("GET", "teams", world.teamRead ?? one(world.team === undefined ? TEAM : world.team)),
    rest("HEAD", "team_members", world.memberCount ?? counted(2)),
    rest("POST", "team_members", world.memberInsert ?? created),
    rest("GET", "profiles", world.profileRead ?? one(world.profile === undefined ? PROFILE : world.profile)),
    rest("PATCH", "profiles", world.profileUpdate ?? noContent),
    rest("POST", "notifications", world.notification ?? created),
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function sent(requests: RecordedRequest[], method: string, table: string): unknown {
  return bodyOf(requests.find((r) => r.method === method && new URL(r.url).pathname === `/rest/v1/${table}`));
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const READ_INVITATION =
  `GET ${URL_BASE}/rest/v1/team_invitations?select=id,team_id,email,status,expires_at,invited_by,token&token=eq.${INVITE_TOKEN}`;
const EXPIRE = `PATCH ${URL_BASE}/rest/v1/team_invitations?token=eq.${INVITE_TOKEN}`;
const READ_TEAM = `GET ${URL_BASE}/rest/v1/teams?select=id,name,owner_id,max_members&id=eq.${TEAM_ID}`;
const COUNT_MEMBERS = `HEAD ${URL_BASE}/rest/v1/team_members?select=*&team_id=eq.${TEAM_ID}&status=eq.active`;
const INSERT_MEMBER = `POST ${URL_BASE}/rest/v1/team_members`;
const MARK_ACCEPTED = EXPIRE;
const READ_PROFILE = `GET ${URL_BASE}/rest/v1/profiles?select=active_team_id,full_name,email&id=eq.${USER_ID}`;
const SET_ACTIVE_TEAM = `PATCH ${URL_BASE}/rest/v1/profiles?id=eq.${USER_ID}`;
const NOTIFY = `POST ${URL_BASE}/rest/v1/notifications`;

Deno.test("accept-team-invitation: a preflight gets ok with the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/accept-team-invitation`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), CORS_HEADERS);
  assertEquals(requests, []);
});

Deno.test("accept-team-invitation: without a Bearer token, or with one that isn't a JWT, it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(acceptRequest(undefined, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("accept-team-invitation: a token the auth server rejects is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(acceptRequest(), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("accept-team-invitation: an expired token is 500 with getClaims' error, before the auth server is asked", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(acceptRequest(undefined, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "JWT has expired" });
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "accept-team-invitation error:"]]);
});

Deno.test("accept-team-invitation: a body without a token, or that isn't JSON, is 400 after the auth check", async () => {
  for (const body of [{}, { token: "" }, { token: null }, "not json"]) {
    const { response, requests } = await fn.call(acceptRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "token is required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("accept-team-invitation: a JSON null body is 500 with the destructuring error", async () => {
  const destructureError = "Cannot destructure property 'token' of '(intermediate value)' as it is null.";
  const { response, requests, logs } = await fn.call(acceptRequest("null"), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: destructureError });
  assertEquals(summary(requests), [AUTH]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "accept-team-invitation error:"]]);
});

Deno.test("accept-team-invitation: the invitation is read by token with the service role", async () => {
  const { requests } = await fn.call(acceptRequest(), routes());
  assertEquals(summary(requests)[1], READ_INVITATION);
  for (const request of requests.slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
});

Deno.test("accept-team-invitation: a failed invitation read is 500 with its message", async () => {
  const invitationRead = postgrestError("permission denied for table team_invitations");
  const { response, requests } = await fn.call(acceptRequest(), routes({ invitationRead }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "permission denied for table team_invitations" });
  assertEquals(summary(requests), [AUTH, READ_INVITATION]);
});

Deno.test("accept-team-invitation: an unknown token is 404", async () => {
  const { response, requests } = await fn.call(acceptRequest(), routes({ invitation: null }));
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: "Invalid invitation link." });
  assertEquals(summary(requests), [AUTH, READ_INVITATION]);
});

Deno.test("accept-team-invitation: an invitation that isn't pending is 400, even when it has expired", async () => {
  for (const status of ["accepted", "cancelled", "expired"]) {
    const invitation = invitationRow({ status, expires_at: "2020-01-01T00:00:00.000Z" });
    const { response, requests } = await fn.call(acceptRequest(), routes({ invitation }));
    assertEquals(response.status, 400, status);
    assertEquals(await response.json(), { error: "Invitation already used or cancelled." });
    assertEquals(summary(requests), [AUTH, READ_INVITATION]);
  }
});

Deno.test("accept-team-invitation: an expired invitation, or one with no expiry, is marked expired and is 400", async () => {
  for (const expires_at of ["2020-01-01T00:00:00.000Z", null]) {
    const { response, requests } = await fn.call(acceptRequest(), routes({ invitation: invitationRow({ expires_at }) }));
    assertEquals(response.status, 400, String(expires_at));
    assertEquals(await response.json(), { error: "Invitation has expired." });
    assertEquals(summary(requests), [AUTH, READ_INVITATION, EXPIRE]);
    assertEquals(sent(requests, "PATCH", "team_invitations"), { status: "expired" });
  }
});

Deno.test("accept-team-invitation: a failed expiry mark still answers that the invitation has expired", async () => {
  const { response } = await fn.call(
    acceptRequest(),
    routes({ invitation: invitationRow({ expires_at: "2020-01-01T00:00:00.000Z" }), invitationUpdate: postgrestError("update failed") }),
  );
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "Invitation has expired." });
});

Deno.test("accept-team-invitation: an invitation sent to another email is 403, and a token with no email matches none", async () => {
  const cases: [string | null, Row][] = [
    ["someone.else@example.test", CLAIMS],
    [EMAIL, { sub: USER_ID, role: "authenticated", aud: "authenticated", exp: 4102444800 }],
  ];
  for (const [email, claims] of cases) {
    const { response, requests } = await fn.call(
      acceptRequest(undefined, `Bearer ${accessToken(claims)}`),
      routes({ invitation: invitationRow({ email }) }),
    );
    assertEquals(response.status, 403, String(email));
    assertEquals(await response.json(), { error: "This invitation was sent to a different email address." });
    assertEquals(summary(requests), [AUTH, READ_INVITATION]);
  }
});

Deno.test("accept-team-invitation: the email match ignores case on both sides", async () => {
  const token = accessToken({ ...CLAIMS, email: "Member@Example.TEST" });
  const { response } = await fn.call(
    acceptRequest(undefined, `Bearer ${token}`),
    routes({ invitation: invitationRow({ email: "MEMBER@example.test" }) }),
  );
  assertEquals(response.status, 200);
});

Deno.test("accept-team-invitation: a team that is gone, or whose read fails, is 404", async () => {
  for (const world of [{ team: null }, { teamRead: postgrestError("permission denied for table teams") }]) {
    const { response, requests } = await fn.call(acceptRequest(), routes(world));
    assertEquals(response.status, 404);
    assertEquals(await response.json(), { error: "Team no longer exists." });
    assertEquals(summary(requests), [AUTH, READ_INVITATION, READ_TEAM]);
  }
});

Deno.test("accept-team-invitation: a team at or over its member limit is 400, counting active members", async () => {
  for (const count of [5, 6]) {
    const { response, requests } = await fn.call(acceptRequest(), routes({ memberCount: counted(count) }));
    assertEquals(response.status, 400, String(count));
    assertEquals(await response.json(), { error: "Team is now full." });
    assertEquals(summary(requests), [AUTH, READ_INVITATION, READ_TEAM, COUNT_MEMBERS]);
    assertEquals(requests[3]?.headers["prefer"], "count=exact");
  }
});

Deno.test("accept-team-invitation: a failed member count counts as none", async () => {
  const { response } = await fn.call(acceptRequest(), routes({ memberCount: postgrestError("count failed") }));
  assertEquals(response.status, 200);
});

Deno.test("accept-team-invitation: an email-locked invitation makes the caller a member, is marked accepted, sets the active team and tells the owner", async () => {
  const { response, requests, logs } = await fn.call(acceptRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(await response.json(), { success: true, team_id: TEAM_ID, team_name: "Northwind Growth" });
  assertEquals(summary(requests), [
    AUTH,
    READ_INVITATION,
    READ_TEAM,
    COUNT_MEMBERS,
    INSERT_MEMBER,
    MARK_ACCEPTED,
    READ_PROFILE,
    SET_ACTIVE_TEAM,
    NOTIFY,
  ]);
  assertEquals(sent(requests, "POST", "team_members"), { team_id: TEAM_ID, user_id: USER_ID, invited_by: INVITER_ID, status: "active" });
  assertEquals(sent(requests, "PATCH", "team_invitations"), { status: "accepted" });
  assertEquals(sent(requests, "PATCH", "profiles"), { active_team_id: TEAM_ID });
  assertEquals(sent(requests, "POST", "notifications"), {
    user_id: OWNER_ID,
    type: "member_joined",
    title: "New Team Member",
    message: "Robin Vale accepted your invitation and joined Northwind Growth",
    data: { team_id: TEAM_ID, member_id: USER_ID },
  });
  assertEquals(logs, []);
});

Deno.test("accept-team-invitation: a generic link invitation accepts any caller and stays pending", async () => {
  const token = accessToken({ ...CLAIMS, email: "anyone@example.test" });
  const { response, requests } = await fn.call(acceptRequest(undefined, `Bearer ${token}`), routes({ invitation: invitationRow({ email: null }) }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_INVITATION, READ_TEAM, COUNT_MEMBERS, INSERT_MEMBER, READ_PROFILE, SET_ACTIVE_TEAM, NOTIFY]);
});

Deno.test("accept-team-invitation: a caller who is already a member goes on as if they had just joined", async () => {
  const memberInsert = postgrestError('duplicate key value violates unique constraint "team_members_team_id_user_id_key"', "23505", 409);
  const { response, requests } = await fn.call(acceptRequest(), routes({ memberInsert }));
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { success: true, team_id: TEAM_ID, team_name: "Northwind Growth" });
  assertEquals(summary(requests).slice(4), [INSERT_MEMBER, MARK_ACCEPTED, READ_PROFILE, SET_ACTIVE_TEAM, NOTIFY]);
});

Deno.test("accept-team-invitation: any other failed member insert is 500 with its message, and nothing after it runs", async () => {
  const memberInsert = postgrestError('new row violates row-level security policy for table "team_members"');
  const { response, requests } = await fn.call(acceptRequest(), routes({ memberInsert }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: 'new row violates row-level security policy for table "team_members"' });
  assertEquals(summary(requests), [AUTH, READ_INVITATION, READ_TEAM, COUNT_MEMBERS, INSERT_MEMBER]);
});

Deno.test("accept-team-invitation: a caller with an active team keeps it", async () => {
  const otherTeam = "7c8d9e0f-1a2b-4d24-936e-7f8091a2b3c4";
  const { response, requests } = await fn.call(acceptRequest(), routes({ profile: { ...PROFILE, active_team_id: otherTeam } }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(-2), [READ_PROFILE, NOTIFY]);
});

Deno.test("accept-team-invitation: the owner's notification names the member by full name, then email, then 'A new member', and no profile sets no active team", async () => {
  const cases: [World, string][] = [
    [{ profile: { ...PROFILE, active_team_id: TEAM_ID, full_name: "" } }, EMAIL],
    [{ profile: { ...PROFILE, active_team_id: TEAM_ID, full_name: null, email: null } }, "A new member"],
    [{ profile: null }, "A new member"],
    [{ profileRead: postgrestError("permission denied for table profiles") }, "A new member"],
  ];
  for (const [world, name] of cases) {
    const { response, requests } = await fn.call(acceptRequest(), routes(world));
    assertEquals(response.status, 200, name);
    assertEquals(summary(requests).slice(-2), [READ_PROFILE, NOTIFY], name);
    const notification = sent(requests, "POST", "notifications");
    const message = typeof notification === "object" && notification !== null && "message" in notification ? notification.message : undefined;
    assertEquals(message, `${name} accepted your invitation and joined Northwind Growth`);
  }
});

Deno.test("accept-team-invitation: failed accept, active-team and notification writes are ignored", async () => {
  const failed = postgrestError("write failed");
  const { response, requests, logs } = await fn.call(
    acceptRequest(),
    routes({ invitationUpdate: failed, profileUpdate: failed, notification: failed }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { success: true, team_id: TEAM_ID, team_name: "Northwind Growth" });
  assertEquals(summary(requests).length, 9);
  assertEquals(logs, []);
});

Deno.test("accept-team-invitation: a token without sub, which the auth server refuses, is 401 after the auth check alone", async () => {
  const token = accessToken({ email: EMAIL, role: "authenticated", aud: "authenticated", exp: 4102444800 });
  const missingSub: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid claim: missing sub claim" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(acceptRequest(undefined, `Bearer ${token}`), [missingSub, ...routes().slice(1)]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
});

Deno.test("accept-team-invitation: a database that can't be reached is 500 with fetch's error", async () => {
  const unreachable = () => Promise.reject(new TypeError("error sending request"));
  const { response, logs } = await fn.call(acceptRequest(), [signedIn, { method: "GET", url: `${URL_BASE}/rest/v1/team_invitations`, respond: unreachable }]);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "TypeError: error sending request" });
  assertEquals(logs, []);
});
