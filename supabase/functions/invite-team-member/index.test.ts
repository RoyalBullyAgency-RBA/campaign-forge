// Pins what invite-team-member does today: only a Bearer token whose claims
// the auth server accepts gets in; the body must carry a team_id and an email,
// which is trimmed and lowercased; with the service role, the team must exist,
// the caller must own it or be an active admin of it, it must have room, the
// email must have no pending invitation and, when it belongs to a profile, that
// person must not be an active member already. Then a pending invitation with a
// fresh token, expiring in seven days, is stored; a person who already has a
// profile gets a team_invitation notification naming the inviter; and the
// answer carries the token and an accept-invite link on SITE_URL, else the
// request's origin. Failed membership, pending and profile reads count as
// nothing found, and a failed notification is ignored. The auth server and the
// database are faked at fetch, behind the real Supabase client.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  SITE_URL: "https://app.example",
};
const USER_ID = "8091a2b3-c4d5-4e6f-8071-a2b3c4d5e6f7";
const OWNER_ID = "91a2b3c4-d5e6-4f70-9182-b3c4d5e6f708";
const INVITEE_ID = "a2b3c4d5-e6f7-4081-a293-c4d5e6f70819";
const TEAM_ID = "b3c4d5e6-f708-4192-b3a4-d5e6f708192a";
const EMAIL = "invitee@example.test";
const CORS_HEADERS = "authorization, x-client-info, apikey, content-type";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const fn = await loadFunction("invite-team-member", ENV);

type Row = Record<string, unknown>;

function base64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** An HS256 access token, so getClaims asks the auth server instead of checking a signature. */
function accessToken(claims: Row): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}.ZmFrZS1zaWduYXR1cmU`;
}

const CLAIMS = { sub: USER_ID, email: "inviter@example.test", role: "authenticated", aud: "authenticated", exp: 4102444800 };
const TOKEN = accessToken(CLAIMS);

function inviteRequest(
  body: unknown = { team_id: TEAM_ID, email: EMAIL },
  authorization: string | null = `Bearer ${TOKEN}`,
  origin: string | null = null,
) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  if (origin !== null) headers.set("Origin", origin);
  return new Request(`${URL_BASE}/functions/v1/invite-team-member`, {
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
      email: "inviter@example.test",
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

const created = () => new Response(null, { status: 201 });

function rows(list: Row[]) {
  return () => Response.json(list);
}

const TEAM = { id: TEAM_ID, name: "Northwind Growth", max_members: 5, owner_id: USER_ID };

interface World {
  team?: Row | null;
  teamRead?: Route["respond"];
  /** The caller's active admin membership read. */
  adminRead?: Route["respond"];
  memberCount?: Route["respond"];
  pendingRead?: Route["respond"];
  /** The profile with the invited email. */
  inviteeRead?: Route["respond"];
  /** The invitee's active membership read. */
  memberRead?: Route["respond"];
  insert?: Route["respond"];
  inviterRead?: Route["respond"];
  notification?: Route["respond"];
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
    rest("GET", "team_members", (request) => {
      const isAdminCheck = new URL(request.url).searchParams.has("role");
      return (isAdminCheck ? world.adminRead : world.memberRead)?.(request) ?? Response.json([]);
    }),
    rest("HEAD", "team_members", world.memberCount ?? counted(2)),
    rest("GET", "team_invitations", world.pendingRead ?? rows([])),
    rest("GET", "profiles", (request) => {
      const byEmail = new URL(request.url).searchParams.has("email");
      const read = byEmail ? world.inviteeRead : world.inviterRead;
      return read?.(request) ?? Response.json(byEmail ? [] : [{ full_name: "Sam Ortega", email: "inviter@example.test" }]);
    }),
    rest("POST", "team_invitations", world.insert ?? created),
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

/** One key of a JSON body, read without trusting its shape. */
function field(body: unknown, key: string): unknown {
  return typeof body === "object" && body !== null && key in body ? Reflect.get(body, key) : undefined;
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const READ_TEAM = `GET ${URL_BASE}/rest/v1/teams?select=id,name,max_members,owner_id&id=eq.${TEAM_ID}`;
const ADMIN_CHECK =
  `GET ${URL_BASE}/rest/v1/team_members?select=id&team_id=eq.${TEAM_ID}&user_id=eq.${USER_ID}&status=eq.active&role=eq.admin`;
const COUNT_MEMBERS = `HEAD ${URL_BASE}/rest/v1/team_members?select=*&team_id=eq.${TEAM_ID}&status=eq.active`;
const PENDING_CHECK = `GET ${URL_BASE}/rest/v1/team_invitations?select=id&team_id=eq.${TEAM_ID}&email=eq.${EMAIL}&status=eq.pending`;
const READ_INVITEE = `GET ${URL_BASE}/rest/v1/profiles?select=id,full_name&email=eq.${EMAIL}`;
const MEMBER_CHECK = `GET ${URL_BASE}/rest/v1/team_members?select=id&team_id=eq.${TEAM_ID}&user_id=eq.${INVITEE_ID}&status=eq.active`;
const INSERT_INVITATION = `POST ${URL_BASE}/rest/v1/team_invitations`;
const READ_INVITER = `GET ${URL_BASE}/rest/v1/profiles?select=full_name,email&id=eq.${USER_ID}`;
const NOTIFY = `POST ${URL_BASE}/rest/v1/notifications`;

const INVITEE = rows([{ id: INVITEE_ID, full_name: "Kai Lund" }]);

Deno.test("invite-team-member: a preflight gets ok with the CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/invite-team-member`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "ok");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), CORS_HEADERS);
  assertEquals(requests, []);
});

Deno.test("invite-team-member: without a Bearer token, or with one that isn't a JWT, it is 401 and calls nothing", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(inviteRequest(undefined, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(response.headers.get("Content-Type"), "application/json");
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
});

Deno.test("invite-team-member: a token the auth server rejects is 401 after the auth check alone", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(inviteRequest(), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [AUTH]);
  assertEquals([requests[0]?.headers["authorization"], requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("invite-team-member: an expired token is 500 with getClaims' error, before the auth server is asked", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(inviteRequest(undefined, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "JWT has expired" });
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "invite-team-member error:"]]);
});

Deno.test("invite-team-member: a body without team_id or email, or that isn't JSON, is 400 after the auth check", async () => {
  for (const body of [{}, { team_id: TEAM_ID }, { email: EMAIL }, { team_id: TEAM_ID, email: "" }, { team_id: "", email: EMAIL }, "not json"]) {
    const { response, requests } = await fn.call(inviteRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "team_id and email are required" });
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("invite-team-member: a JSON null body is 500 with the destructuring error", async () => {
  const destructureError = "Cannot destructure property 'team_id' of '(intermediate value)' as it is null.";
  const { response, requests, logs } = await fn.call(inviteRequest("null"), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: destructureError });
  assertEquals(summary(requests), [AUTH]);
  assertEquals(logs.map((line) => [line.level, line.args[0]]), [["error", "invite-team-member error:"]]);
});

Deno.test("invite-team-member: a failed team read is 500 with its message, and an unknown team is 404", async () => {
  const failed = await fn.call(inviteRequest(), routes({ teamRead: postgrestError("permission denied for table teams") }));
  assertEquals(failed.response.status, 500);
  assertEquals(await failed.response.json(), { error: "permission denied for table teams" });
  assertEquals(summary(failed.requests), [AUTH, READ_TEAM]);

  const missing = await fn.call(inviteRequest(), routes({ team: null }));
  assertEquals(missing.response.status, 404);
  assertEquals(await missing.response.json(), { error: "Team not found." });
  assertEquals(summary(missing.requests), [AUTH, READ_TEAM]);
});

Deno.test("invite-team-member: a caller who neither owns the team nor is an active admin of it is 403", async () => {
  const team = { ...TEAM, owner_id: OWNER_ID };
  for (const adminRead of [rows([]), postgrestError("permission denied for table team_members")]) {
    const { response, requests } = await fn.call(inviteRequest(), routes({ team, adminRead }));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Not authorized to invite to this team." });
    assertEquals(summary(requests), [AUTH, READ_TEAM, ADMIN_CHECK]);
  }
});

Deno.test("invite-team-member: an active admin who doesn't own the team may invite", async () => {
  const team = { ...TEAM, owner_id: OWNER_ID };
  const { response, requests } = await fn.call(inviteRequest(), routes({ team, adminRead: rows([{ id: "membership-1" }]) }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, READ_TEAM, ADMIN_CHECK, COUNT_MEMBERS, PENDING_CHECK, READ_INVITEE, INSERT_INVITATION, READ_INVITER]);
});

Deno.test("invite-team-member: a team at or over its member limit is 400", async () => {
  for (const count of [5, 9]) {
    const { response, requests } = await fn.call(inviteRequest(), routes({ memberCount: counted(count) }));
    assertEquals(response.status, 400, String(count));
    assertEquals(await response.json(), { error: "Team is full." });
    assertEquals(summary(requests), [AUTH, READ_TEAM, COUNT_MEMBERS]);
    assertEquals(requests[2]?.headers["prefer"], "count=exact");
  }
});

Deno.test("invite-team-member: a failed member count counts as none", async () => {
  const { response } = await fn.call(inviteRequest(), routes({ memberCount: postgrestError("count failed") }));
  assertEquals(response.status, 200);
});

Deno.test("invite-team-member: an email with a pending invitation to the team is 400", async () => {
  const { response, requests } = await fn.call(inviteRequest(), routes({ pendingRead: rows([{ id: "invitation-1" }]) }));
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "An invitation to this email is already pending." });
  assertEquals(summary(requests), [AUTH, READ_TEAM, COUNT_MEMBERS, PENDING_CHECK]);
});

Deno.test("invite-team-member: two pending invitations, or a failed pending read, count as none pending", async () => {
  for (const pendingRead of [rows([{ id: "invitation-1" }, { id: "invitation-2" }]), postgrestError("permission denied")]) {
    const { response } = await fn.call(inviteRequest(), routes({ pendingRead }));
    assertEquals(response.status, 200);
  }
});

Deno.test("invite-team-member: the email is trimmed and lowercased for every read and the invitation", async () => {
  const { requests } = await fn.call(inviteRequest({ team_id: TEAM_ID, email: "  Invitee@Example.TEST " }), routes());
  assertEquals(summary(requests).slice(3, 5), [PENDING_CHECK, READ_INVITEE]);
  assertEquals(field(sent(requests, "POST", "team_invitations"), "email"), EMAIL);
});

Deno.test("invite-team-member: a person who is already an active member is 400", async () => {
  const { response, requests } = await fn.call(inviteRequest(), routes({ inviteeRead: INVITEE, memberRead: rows([{ id: "membership-2" }]) }));
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "This person is already a member." });
  assertEquals(summary(requests), [AUTH, READ_TEAM, COUNT_MEMBERS, PENDING_CHECK, READ_INVITEE, MEMBER_CHECK]);
});

Deno.test("invite-team-member: a new email gets a pending invitation for a week and an accept-invite link on SITE_URL", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(inviteRequest(), routes());
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Content-Type"), "application/json");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(summary(requests), [AUTH, READ_TEAM, COUNT_MEMBERS, PENDING_CHECK, READ_INVITEE, INSERT_INVITATION, READ_INVITER]);
  for (const request of requests.slice(1)) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }

  const invitation = sent(requests, "POST", "team_invitations");
  const token = field(invitation, "token");
  assert(typeof token === "string");
  assertMatch(token, UUID);
  const expiresAt = Date.parse(String(field(invitation, "expires_at")));
  assert(expiresAt >= before + WEEK_MS && expiresAt <= after + WEEK_MS);
  assertEquals(invitation, {
    team_id: TEAM_ID,
    email: EMAIL,
    token,
    invited_by: USER_ID,
    status: "pending",
    expires_at: new Date(expiresAt).toISOString(),
  });
  assertEquals(await response.json(), { success: true, invite_url: `https://app.example/accept-invite?token=${token}`, token });
  assertEquals(logs, []);
});

Deno.test("invite-team-member: each invitation gets its own token", async () => {
  const first = field(sent((await fn.call(inviteRequest(), routes())).requests, "POST", "team_invitations"), "token");
  const second = field(sent((await fn.call(inviteRequest(), routes())).requests, "POST", "team_invitations"), "token");
  assert(first !== second);
});

Deno.test("invite-team-member: a failed invitation insert is 500 with its message", async () => {
  const insert = postgrestError('new row violates row-level security policy for table "team_invitations"');
  const { response, requests } = await fn.call(inviteRequest(), routes({ insert }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: 'new row violates row-level security policy for table "team_invitations"' });
  assertEquals(summary(requests).at(-1), INSERT_INVITATION);
});

Deno.test("invite-team-member: a person with a profile but no membership is invited and notified, named by the inviter's full name, email or 'Someone'", async () => {
  const cases: [Route["respond"], string][] = [
    [rows([{ full_name: "Sam Ortega", email: "inviter@example.test" }]), "Sam Ortega"],
    [rows([{ full_name: "", email: "inviter@example.test" }]), "inviter@example.test"],
    [rows([{ full_name: null, email: null }]), "Someone"],
    [rows([]), "Someone"],
    [postgrestError("permission denied for table profiles"), "Someone"],
  ];
  for (const [inviterRead, name] of cases) {
    const { response, requests } = await fn.call(inviteRequest(), routes({ inviteeRead: INVITEE, inviterRead }));
    assertEquals(response.status, 200, name);
    assertEquals(summary(requests).slice(4), [READ_INVITEE, MEMBER_CHECK, INSERT_INVITATION, READ_INVITER, NOTIFY], name);
    const token = field(sent(requests, "POST", "team_invitations"), "token");
    assertEquals(sent(requests, "POST", "notifications"), {
      user_id: INVITEE_ID,
      type: "team_invitation",
      title: "Team Invitation",
      message: `${name} invited you to join Northwind Growth`,
      data: { team_id: TEAM_ID, token },
    });
  }
});

Deno.test("invite-team-member: a failed membership read or notification is ignored", async () => {
  const failed = postgrestError("permission denied");
  const { response, requests } = await fn.call(inviteRequest(), routes({ inviteeRead: INVITEE, memberRead: failed, notification: failed }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).at(-1), NOTIFY);
});

Deno.test("invite-team-member: a failed invitee profile read invites without a notification", async () => {
  const { response, requests } = await fn.call(inviteRequest(), routes({ inviteeRead: postgrestError("permission denied") }));
  assertEquals(response.status, 200);
  assertEquals(summary(requests).slice(4), [READ_INVITEE, INSERT_INVITATION, READ_INVITER]);
});

Deno.test("invite-team-member: without SITE_URL the link is on the request's origin, and without either it is relative", async () => {
  const noSite = await loadFunction("invite-team-member", { ...ENV, SITE_URL: "" });
  const fromOrigin = await noSite.call(inviteRequest(undefined, `Bearer ${TOKEN}`, "https://preview.example"), routes());
  const withOrigin: unknown = await fromOrigin.response.json();
  assertEquals(field(withOrigin, "invite_url"), `https://preview.example/accept-invite?token=${String(field(withOrigin, "token"))}`);

  const bare = await noSite.call(inviteRequest(), routes());
  const relative: unknown = await bare.response.json();
  assertEquals(field(relative, "invite_url"), `/accept-invite?token=${String(field(relative, "token"))}`);
});

Deno.test("invite-team-member: SITE_URL wins over the request's origin", async () => {
  const { response } = await fn.call(inviteRequest(undefined, `Bearer ${TOKEN}`, "https://preview.example"), routes());
  const answer: unknown = await response.json();
  assertEquals(field(answer, "invite_url"), `https://app.example/accept-invite?token=${String(field(answer, "token"))}`);
});

Deno.test("invite-team-member: a database that can't be reached is 500 with fetch's error", async () => {
  const unreachable = () => Promise.reject(new TypeError("error sending request"));
  const { response } = await fn.call(inviteRequest(), [signedIn, { method: "GET", url: `${URL_BASE}/rest/v1/teams`, respond: unreachable }]);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "TypeError: error sending request" });
});
