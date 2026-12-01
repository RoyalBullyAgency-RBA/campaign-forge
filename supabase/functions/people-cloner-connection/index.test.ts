// Pins what people-cloner-connection does today: a preflight gets open CORS
// headers, anything but POST is 405, and only a Bearer token whose claims the
// auth server accepts, with a sub, gets in; there is no try/catch around the
// auth check, so a thrown error there is the runtime's plain 500. A body that
// isn't JSON, an unknown action or a team_id that isn't a UUID is 400. Every
// action needs team membership and every action but "status" needs the team's
// owner or an admin (403 otherwise); only then are a missing encryption key or
// base URL a 503. "status" answers the connection and its profile counts.
// "connect" and "rotate" check the token's shape, try it against People
// Cloner's people list before storing anything, save the connection and the
// AES-GCM-encrypted token, then sync and run the revocation cleanup. "sync"
// does the same with the stored token, refusing a revoked connection or an
// unreadable token. "disconnect" revokes every known person, deletes the
// stored token and marks the connection disconnected. Thrown errors after the
// checks are 500, logging only the action and a code. No answer or log line
// carries the token. The sync and cleanup internals are pinned in their own
// _shared tests; these tests pin the handler. The auth server, the database
// and People Cloner's API are faked at fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { decryptCredential, encryptCredential } from "../_shared/peopleClonerCrypto.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const REST = `${URL_BASE}/rest/v1`;
const PEOPLE_CLONER = "https://people-cloner.example";
const ENCRYPTION_KEY = "made-up-people-cloner-credential-key";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  PEOPLE_CLONER_BASE_URL: PEOPLE_CLONER,
  PEOPLE_CLONER_CREDENTIAL_ENCRYPTION_KEY: ENCRYPTION_KEY,
};
const USER_ID = "f6a7b8c9-d0e1-4f2a-a3b4-e5f6a7b8c9d0";
const TEAM_ID = "a7b8c9d0-e1f2-4a3b-b4c5-f6a7b8c9d0e1";
const CONNECTION_ID = "b8c9d0e1-f2a3-4b4c-85d6-a7b8c9d0e1f2";
const PERSON_ID = "c9d0e1f2-a3b4-4c5d-96e7-b8c9d0e1f2a3";
const GONE_PERSON_ID = "d0e1f2a3-b4c5-4d6e-a7f8-c9d0e1f2a3b4";
const PROFILE_ID = "e1f2a3b4-c5d6-4e7f-b8a9-d0e1f2a3b4c5";
const CREDENTIAL = "pc_live_madeUpToken1234567890";
const STORED_CREDENTIAL = "pc_live_storedToken0987654321";
const FILENAMES = [
  "00-start-here.md",
  "01-personal-background.md",
  "02-writing-style.md",
  "03-speaking-style.md",
  "04-examples.md",
  "05-accuracy-notes.md",
];

const fn = await loadFunction("people-cloner-connection", ENV);
const storedSecret = await encryptCredential(STORED_CREDENTIAL, ENCRYPTION_KEY);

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

const CLAIMS = { sub: USER_ID, email: "admin@example.test", role: "authenticated", aud: "authenticated", exp: 4102444800 };
const TOKEN = accessToken(CLAIMS);

function connectionRequest(body: unknown, authorization: string | null = `Bearer ${TOKEN}`, method = "POST") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Request(`${URL_BASE}/functions/v1/people-cloner-connection`, { method, headers, body: method === "GET" ? undefined : text });
}

const AUTH_USER = {
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "admin@example.test",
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
function counted(count: number): Response {
  return new Response(null, { status: 200, headers: { "Content-Range": count === 0 ? "*/0" : `0-${String(count - 1)}/${String(count)}` } });
}

const noContent = () => new Response(null, { status: 204 });

function connectionRow(overrides: Row = {}): Row {
  return {
    id: CONNECTION_ID,
    team_id: TEAM_ID,
    created_by: USER_ID,
    provider: "people_cloner",
    status: "connected",
    token_prefix: "pc_live_sto",
    last_synced_at: "2026-11-28T09:00:00+00:00",
    last_checked_at: "2026-11-28T09:00:00+00:00",
    last_error_code: null,
    created_at: "2026-11-01T09:00:00+00:00",
    updated_at: "2026-11-28T09:00:00+00:00",
    ...overrides,
  };
}

/** The connection as statusPayload answers it: everything but created_by. */
function answered(row: Row): Row {
  return Object.fromEntries(Object.entries(row).filter(([key]) => key !== "created_by"));
}

/** People Cloner's published profile for a person, in the envelope the adapter reads. */
function profilePayload() {
  return {
    profile: {
      id: PROFILE_ID,
      version: 2,
      schema_version: 1,
      published_at: "2026-11-20T10:00:00Z",
      consent: { allow_output_retention: false, updated_at: "2026-11-19T10:00:00Z" },
      files: FILENAMES.map((filename) => ({ filename, content: `# ${filename}\nMade-up profile text.` })),
    },
  };
}

interface World {
  member?: unknown;
  manager?: unknown;
  /** The nth read of the team's connection in this call, from 0. */
  connection?: (n: number) => Row | null;
  counts?: { total: number; active: number };
  insertConnection?: Route["respond"];
  updateConnection?: Route["respond"];
  storeSecret?: Route["respond"];
  deleteSecret?: Route["respond"];
  secret?: Route["respond"];
  list?: Route["respond"];
  profile?: Route["respond"];
  known?: Row[];
  revocations?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  let connectionReads = 0;
  return [
    signedIn,
    rest("POST", "rpc/is_team_member_or_owner", () => Response.json("member" in world ? world.member : true)),
    rest("POST", "rpc/is_team_owner_or_admin", () => Response.json("manager" in world ? world.manager : true)),
    rest("GET", "people_profile_connections", () => {
      const row = (world.connection ?? (() => connectionRow()))(connectionReads);
      connectionReads += 1;
      return Response.json(row ? [row] : []);
    }),
    rest("POST", "people_profile_connections", world.insertConnection ?? (() => Response.json({ id: CONNECTION_ID }, { status: 201 }))),
    rest("PATCH", "people_profile_connections", world.updateConnection ?? noContent),
    rest("HEAD", "people_profiles", (request) => {
      const counts = world.counts ?? { total: 3, active: 2 };
      return counted(new URL(request.url).searchParams.has("availability") ? counts.active : counts.total);
    }),
    rest("GET", "people_profiles", () => Response.json(world.known ?? [{ external_person_id: PERSON_ID }])),
    // An upsert without a select answers an empty 201.
    rest("POST", "people_profile_connection_secrets", world.storeSecret ?? (() => new Response(null, { status: 201 }))),
    rest(
      "GET",
      "people_profile_connection_secrets",
      world.secret ?? (() => Response.json([{ credential_ciphertext: storedSecret.ciphertext, credential_iv: storedSecret.iv }])),
    ),
    rest("DELETE", "people_profile_connection_secrets", world.deleteSecret ?? noContent),
    rest("POST", "rpc/people_profile_import_snapshot", () => Response.json("f2a3b4c5-d6e7-4f8a-89b0-e1f2a3b4c5d6")),
    rest("POST", "rpc/people_profile_record_revocations", world.revocations ?? (() => Response.json(1))),
    rest("GET", "people_profile_revocation_events", () => Response.json([])),
    {
      method: "GET",
      url: `${PEOPLE_CLONER}/api/integrations/v1/people`,
      respond: world.list ?? (() => Response.json({ people: [{ id: PERSON_ID, display_name: "Robin Example", availability: "active" }] })),
    },
    { method: "GET", url: `${PEOPLE_CLONER}/api/integrations/v1/people/${PERSON_ID}/profile`, respond: world.profile ?? (() => Response.json(profilePayload())) },
  ];
}

/** Each request as one line; the two profile counts run at once, so they are put in a fixed order. */
function summary(requests: RecordedRequest[]) {
  const lines = requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
  const counts = lines.filter((line) => line.startsWith("HEAD ")).sort();
  return lines.map((line) => line.startsWith("HEAD ") ? counts.shift() : line);
}

function logged(logs: { level: string; args: unknown[] }[]) {
  return logs.map((line) => [line.level, ...line.args]);
}

function bodyOf(request: RecordedRequest | undefined): Row {
  const body: unknown = JSON.parse(request?.body ?? "null");
  if (!isRecord(body)) throw new Error(`not a JSON object: ${String(request?.body)}`);
  return body;
}

function sent(requests: RecordedRequest[], method: string, path: string): Row[] {
  return requests.filter((r) => r.method === method && new URL(r.url).pathname === `/rest/v1/${path}`).map(bodyOf);
}

/** A log line as the function writes it: the event, then its fields as JSON. */
function event(name: string, fields: Row): unknown[] {
  return ["log", `[people-cloner] ${name}`, JSON.stringify(fields)];
}

const AUTH = `GET ${URL_BASE}/auth/v1/user`;
const MEMBER = `POST ${REST}/rpc/is_team_member_or_owner`;
const MANAGER = `POST ${REST}/rpc/is_team_owner_or_admin`;
const LOAD =
  `GET ${REST}/people_profile_connections?select=id,team_id,created_by,provider,status,token_prefix,last_synced_at,last_checked_at,last_error_code,created_at,updated_at&team_id=eq.${TEAM_ID}`;
const COUNTS = [
  `HEAD ${REST}/people_profiles?select=id&connection_id=eq.${CONNECTION_ID}`,
  `HEAD ${REST}/people_profiles?select=id&connection_id=eq.${CONNECTION_ID}&availability=eq.active`,
];
const LIST = `GET ${PEOPLE_CLONER}/api/integrations/v1/people`;
const INSERT_CONNECTION = `POST ${REST}/people_profile_connections?select=id`;
const UPDATE_CONNECTION = `PATCH ${REST}/people_profile_connections?id=eq.${CONNECTION_ID}`;
const STORE_SECRET = `POST ${REST}/people_profile_connection_secrets?on_conflict=connection_id`;
const READ_SECRET =
  `GET ${REST}/people_profile_connection_secrets?select=credential_ciphertext,credential_iv&connection_id=eq.${CONNECTION_ID}`;
const SYNC = [
  UPDATE_CONNECTION,
  LIST,
  `GET ${PEOPLE_CLONER}/api/integrations/v1/people/${PERSON_ID}/profile`,
  `POST ${REST}/rpc/people_profile_import_snapshot`,
  `GET ${REST}/people_profiles?select=external_person_id&connection_id=eq.${CONNECTION_ID}&availability=eq.active`,
  UPDATE_CONNECTION,
];
const CLEANUP = `GET ${REST}/people_profile_revocation_events?select=id,state,retention_allowed,attempts&state=neq.completed&order=detected_at.asc&limit=25`;
const SYNCED = {
  status: "connected",
  profileCount: 1,
  updatedCount: 1,
  unavailableCount: 0,
  failedCount: 0,
  reconciled: true,
  errorCode: null,
};
const NO_CLEANUP = { eventsProcessed: 0, eventsCompleted: 0, objectsDeleted: 0, objectsPending: 0, errors: 0 };
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
};
const NOT_CONFIGURED = { error: "Integration is not configured. Contact the project owner." };
const FAILED = { error: "The request could not be completed. Please try again." };

Deno.test("people-cloner-connection: a preflight gets an empty answer with open CORS headers and calls nothing", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/people-cloner-connection`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(Object.fromEntries(response.headers), CORS);
  assertEquals(requests, []);
});

Deno.test("people-cloner-connection: anything but POST is 405 and calls nothing", async () => {
  const { response, requests } = await fn.call(connectionRequest({}, `Bearer ${TOKEN}`, "GET"), routes());
  assertEquals(response.status, 405);
  assertEquals(Object.fromEntries(response.headers), { ...CORS, "content-type": "application/json" });
  assertEquals(await response.json(), { error: "Method not allowed" });
  assertEquals(requests, []);
});

Deno.test("people-cloner-connection: without a Bearer token, with one that isn't a JWT, or one the auth server rejects, it is 401", async () => {
  for (const authorization of [null, "Basic abc", TOKEN, "Bearer not-a-jwt"]) {
    const { response, requests } = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }, authorization), routes());
    assertEquals(response.status, 401, String(authorization));
    assertEquals(await response.json(), { error: "Unauthorized" });
    assertEquals(requests, []);
  }
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const refused = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }), [rejected, ...routes().slice(1)]);
  assertEquals(refused.response.status, 401);
  assertEquals(summary(refused.requests), [AUTH]);
  assertEquals([refused.requests[0]?.headers["authorization"], refused.requests[0]?.headers["apikey"]], [`Bearer ${TOKEN}`, "anon-key"]);
});

Deno.test("people-cloner-connection: an expired token throws, which the runtime answers with a plain 500", async () => {
  const expired = accessToken({ ...CLAIMS, exp: 1700000000 });
  const { response, requests, logs } = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }, `Bearer ${expired}`), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Internal Server Error");
  assertEquals(requests, []);
  assertEquals(logs.map((line) => [line.level, line.args[0] instanceof Error ? line.args[0].message : line.args[0]]), [["error", "JWT has expired"]]);
});

Deno.test("people-cloner-connection: a body that isn't JSON, an unknown action or a bad team_id is 400 after the auth check", async () => {
  const cases: [unknown, unknown][] = [
    ["not json", { error: "Invalid request body" }],
    [{ team_id: TEAM_ID }, { error: "Unknown action" }],
    [{ action: "delete", team_id: TEAM_ID }, { error: "Unknown action" }],
    [{ action: "status" }, { error: "team_id required" }],
    [{ action: "status", team_id: "team-1" }, { error: "team_id required" }],
  ];
  for (const [body, answer] of cases) {
    const { response, requests } = await fn.call(connectionRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), answer);
    assertEquals(summary(requests), [AUTH]);
  }
});

Deno.test("people-cloner-connection: someone outside the team is 403 for every action", async () => {
  for (const action of ["status", "connect", "rotate", "sync", "disconnect"]) {
    const { response, requests } = await fn.call(connectionRequest({ action, team_id: TEAM_ID, credential: CREDENTIAL }), routes({ member: false }));
    assertEquals(response.status, 403, action);
    assertEquals(await response.json(), { error: "Not authorized for this team" });
    assertEquals(summary(requests), [AUTH, MEMBER]);
    assertEquals(bodyOf(requests[1]), { _team_id: TEAM_ID, _actor_uid: USER_ID });
    assertEquals(requests[1]?.headers["authorization"], "Bearer service-role-key");
  }
});

Deno.test("people-cloner-connection: a plain member may read the status but not manage the connection", async () => {
  const status = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }), routes({ manager: false }));
  assertEquals(status.response.status, 200);
  assertEquals(summary(status.requests).slice(0, 3), [AUTH, MEMBER, LOAD]);

  for (const action of ["connect", "rotate", "sync", "disconnect"]) {
    const { response, requests } = await fn.call(connectionRequest({ action, team_id: TEAM_ID, credential: CREDENTIAL }), routes({ manager: false }));
    assertEquals(response.status, 403, action);
    assertEquals(await response.json(), { error: "Only the team owner or an admin can manage this connection" });
    assertEquals(summary(requests), [AUTH, MEMBER, MANAGER]);
    assertEquals(bodyOf(requests[2]), { _team_id: TEAM_ID, _actor_uid: USER_ID });
  }
});

Deno.test("people-cloner-connection: anything but a true answer from the membership checks is a no", async () => {
  for (const member of [null, "true", 1]) {
    const { response } = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }), routes({ member }));
    assertEquals(response.status, 403, JSON.stringify(member));
  }
});

Deno.test("people-cloner-connection: a missing encryption key or base URL is 503 after the permission checks, and logged", async () => {
  const cases: [Record<string, string>, string][] = [
    [{ PEOPLE_CLONER_CREDENTIAL_ENCRYPTION_KEY: "  " }, "missing_encryption_key"],
    [{ PEOPLE_CLONER_BASE_URL: "" }, "missing_base_url"],
  ];
  for (const [missing, code] of cases) {
    const unconfigured = await loadFunction("people-cloner-connection", { ...ENV, ...missing });
    const { response, requests, logs } = await unconfigured.call(connectionRequest({ action: "status", team_id: TEAM_ID }), routes());
    assertEquals(response.status, 503);
    assertEquals(await response.json(), NOT_CONFIGURED);
    assertEquals(summary(requests), [AUTH, MEMBER]);
    assertEquals(logged(logs), [event(code, { team_id: TEAM_ID })]);
  }
});

Deno.test("people-cloner-connection: status answers the connection without who made it, with its profile counts", async () => {
  const { response, requests, logs } = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }), routes());
  assertEquals(response.status, 200);
  assertEquals(Object.fromEntries(response.headers), { ...CORS, "content-type": "application/json" });
  assertEquals(await response.json(), { connected: true, connection: answered(connectionRow()), profile_count: 3, active_profile_count: 2 });
  assertEquals(summary(requests), [AUTH, MEMBER, LOAD, ...COUNTS]);
  assertEquals(requests.filter((r) => r.method === "HEAD").map((r) => r.headers["prefer"]), ["count=exact", "count=exact"]);
  assertEquals(logs, []);
});

Deno.test("people-cloner-connection: status of a team with no connection, or a disconnected one, is not connected", async () => {
  const none = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }), routes({ connection: () => null }));
  assertEquals(await none.response.json(), { connected: false, connection: null });
  assertEquals(summary(none.requests), [AUTH, MEMBER, LOAD]);

  const disconnected = connectionRow({ status: "disconnected", token_prefix: null });
  const off = await fn.call(connectionRequest({ action: "status", team_id: TEAM_ID }), routes({ connection: () => disconnected, counts: { total: 0, active: 0 } }));
  assertEquals(await off.response.json(), { connected: false, connection: answered(disconnected), profile_count: 0, active_profile_count: 0 });
});

Deno.test("people-cloner-connection: connect tries the token, saves the connection and the encrypted token, then syncs", async () => {
  const saved = connectionRow({ token_prefix: "pc_live_mad" });
  const before = Date.now();
  const { response, requests, logs } = await fn.call(
    connectionRequest({ action: "connect", team_id: TEAM_ID, credential: `  ${CREDENTIAL} ` }),
    routes({ connection: (n) => n === 0 ? null : saved }),
  );
  const after = Date.now();
  assertEquals(response.status, 200);
  const text = await response.text();
  assertEquals(JSON.parse(text), {
    connected: true,
    connection: answered(saved),
    profile_count: 3,
    active_profile_count: 2,
    sync: SYNCED,
  });
  assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LIST, LOAD, INSERT_CONNECTION, STORE_SECRET, ...SYNC, CLEANUP, LOAD, ...COUNTS]);

  const providerCalls = requests.filter((r) => r.url.startsWith(PEOPLE_CLONER));
  assertEquals(providerCalls.map((r) => [r.headers["authorization"], r.headers["accept"]]), providerCalls.map(() => [`Bearer ${CREDENTIAL}`, "application/json"]));
  for (const request of requests.filter((r) => r.url.startsWith(REST))) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }

  assertEquals(sent(requests, "POST", "people_profile_connections"), [{
    team_id: TEAM_ID,
    created_by: USER_ID,
    provider: "people_cloner",
    status: "connected",
    token_prefix: "pc_live_mad",
  }]);
  const store = requests.find((r) => r.url.includes("people_profile_connection_secrets?on_conflict"));
  assert(store?.headers["prefer"]?.includes("resolution=merge-duplicates"), store?.headers["prefer"]);
  const [secret] = sent(requests, "POST", "people_profile_connection_secrets");
  assertEquals(Object.keys(secret ?? {}), ["connection_id", "credential_ciphertext", "credential_iv", "credential_key_version", "rotated_at"]);
  assertEquals([secret?.["connection_id"], secret?.["credential_key_version"]], [CONNECTION_ID, 1]);
  const rotatedAt = Date.parse(String(secret?.["rotated_at"]));
  assert(rotatedAt >= before && rotatedAt <= after, String(secret?.["rotated_at"]));
  assertEquals(await decryptCredential(String(secret?.["credential_ciphertext"]), String(secret?.["credential_iv"]), ENCRYPTION_KEY), CREDENTIAL);

  assertEquals(logged(logs), [
    event("connected", { team_id: TEAM_ID, connection_id: CONNECTION_ID, key_version: 1 }),
    event("sync_complete", { connection_id: CONNECTION_ID, ...SYNCED, cleanup: NO_CLEANUP }),
  ]);
  for (const line of [...requests.filter((r) => !r.url.startsWith(PEOPLE_CLONER)).map((r) => JSON.stringify(r)), text, JSON.stringify(logs)]) {
    assert(!line.includes(CREDENTIAL));
  }
});

Deno.test("people-cloner-connection: rotate updates the existing connection, keeps its id and logs rotated", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(
    connectionRequest({ action: "rotate", team_id: TEAM_ID, credential: CREDENTIAL }),
    routes(),
  );
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LIST, LOAD, UPDATE_CONNECTION, STORE_SECRET, ...SYNC, CLEANUP, LOAD, ...COUNTS]);
  const [update] = sent(requests, "PATCH", "people_profile_connections");
  const updatedAt = Date.parse(String(update?.["updated_at"]));
  assert(updatedAt >= before && updatedAt <= after, String(update?.["updated_at"]));
  assertEquals({ ...update, updated_at: "NOW" }, { status: "connected", token_prefix: "pc_live_mad", last_error_code: null, updated_at: "NOW" });
  assertEquals(logged(logs)[0], event("rotated", { team_id: TEAM_ID, connection_id: CONNECTION_ID, key_version: 1 }));
});

Deno.test("people-cloner-connection: the stored key version follows PEOPLE_CLONER_CREDENTIAL_KEY_VERSION", async () => {
  const versioned = await loadFunction("people-cloner-connection", { ...ENV, PEOPLE_CLONER_CREDENTIAL_KEY_VERSION: "3" });
  const { requests, logs } = await versioned.call(connectionRequest({ action: "rotate", team_id: TEAM_ID, credential: CREDENTIAL }), routes());
  assertEquals(sent(requests, "POST", "people_profile_connection_secrets")[0]?.["credential_key_version"], 3);
  assertEquals(logged(logs)[0], event("rotated", { team_id: TEAM_ID, connection_id: CONNECTION_ID, key_version: 3 }));
});

Deno.test("people-cloner-connection: a token that doesn't look like a People Cloner token is 400 before anything is tried", async () => {
  for (const credential of [undefined, "", "pc_test_madeUpToken1234567890", "pc_live_short", `pc_live_${"a".repeat(257)}`, "pc_live_has spaces in it!!"]) {
    const { response, requests } = await fn.call(connectionRequest({ action: "connect", team_id: TEAM_ID, credential }), routes());
    assertEquals(response.status, 400, String(credential));
    assertEquals(await response.json(), { error: "That does not look like a People Cloner token." });
    assertEquals(summary(requests), [AUTH, MEMBER, MANAGER]);
  }
});

Deno.test("people-cloner-connection: a token People Cloner refuses or can't check is answered by kind, logged without the token, and nothing is stored", async () => {
  const cases: [Route["respond"], number, string, string, string][] = [
    [() => Response.json({ error: "invalid_token" }, { status: 401 }), 400, "People Cloner rejected that token.", "unauthorized", "credential_rejected"],
    [() => new Response("Forbidden", { status: 403 }), 400, "People Cloner rejected that token.", "unauthorized", "credential_rejected"],
    [() => new Response("Bad Gateway", { status: 503 }), 502, "People Cloner is unavailable right now. Try again shortly.", "retryable", "provider_unavailable"],
    [() => new Response(null, { status: 429 }), 502, "People Cloner is unavailable right now. Try again shortly.", "retryable", "provider_unavailable"],
    [() => Promise.reject(new TypeError("error sending request")), 502, "People Cloner is unavailable right now. Try again shortly.", "retryable", "network_or_timeout"],
    [() => new Response("<html></html>", { status: 200 }), 502, "People Cloner returned an unexpected response.", "validation", "invalid_json"],
    [() => Response.json({ people: "none" }), 502, "People Cloner returned an unexpected response.", "validation", "invalid_list_shape"],
    [() => new Response(null, { status: 302, headers: { Location: "https://elsewhere.example/login" } }), 502, "People Cloner returned an unexpected response.", "validation", "cross_origin_redirect"],
    [() => new Response(null, { status: 404 }), 502, "People Cloner returned an unexpected response.", "not_found", "person_not_found"],
  ];
  for (const [list, status, error, kind, code] of cases) {
    const { response, requests, logs } = await fn.call(connectionRequest({ action: "connect", team_id: TEAM_ID, credential: CREDENTIAL }), routes({ list }));
    assertEquals(response.status, status, code);
    assertEquals(await response.json(), { error });
    assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LIST]);
    assertEquals(logged(logs), [event("verify_failed", { team_id: TEAM_ID, kind, code })]);
  }
});

Deno.test("people-cloner-connection: a failed connection save is 500, logging only the action and a code", async () => {
  const denied = postgrestError("permission denied for table people_profile_connections");
  const cases: [World, string][] = [
    [{ connection: () => null, insertConnection: denied }, INSERT_CONNECTION],
    [{ updateConnection: denied }, UPDATE_CONNECTION],
  ];
  for (const [world, save] of cases) {
    const { response, requests, logs } = await fn.call(connectionRequest({ action: "connect", team_id: TEAM_ID, credential: CREDENTIAL }), routes(world));
    assertEquals(response.status, 500);
    assertEquals(await response.json(), FAILED);
    assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LIST, LOAD, save]);
    assertEquals(logged(logs), [event("unhandled_error", { team_id: TEAM_ID, action: "connect", code: "internal_error" })]);
  }
});

Deno.test("people-cloner-connection: a token that can't be stored marks the connection errored and is 500, without a sync", async () => {
  const storeSecret = postgrestError("permission denied for table people_profile_connection_secrets");
  const { response, requests, logs } = await fn.call(connectionRequest({ action: "rotate", team_id: TEAM_ID, credential: CREDENTIAL }), routes({ storeSecret }));
  assertEquals(response.status, 500);
  assertEquals(await response.json(), FAILED);
  assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LIST, LOAD, UPDATE_CONNECTION, STORE_SECRET, UPDATE_CONNECTION]);
  assertEquals(bodyOf(requests.at(-1)), { status: "error", last_error_code: "credential_storage_failed" });
  assertEquals(logged(logs), [event("unhandled_error", { team_id: TEAM_ID, action: "rotate", code: "internal_error" })]);
});

Deno.test("people-cloner-connection: sync runs with the stored token and answers the refreshed status", async () => {
  const synced = connectionRow({ last_synced_at: "2026-11-29T12:00:00+00:00" });
  const { response, requests, logs } = await fn.call(
    connectionRequest({ action: "sync", team_id: TEAM_ID }),
    routes({ connection: (n) => n === 0 ? connectionRow() : synced }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { connected: true, connection: answered(synced), profile_count: 3, active_profile_count: 2, sync: SYNCED });
  assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LOAD, READ_SECRET, ...SYNC, CLEANUP, LOAD, ...COUNTS]);
  const providerCalls = requests.filter((r) => r.url.startsWith(PEOPLE_CLONER));
  assertEquals(providerCalls.map((r) => r.headers["authorization"]), providerCalls.map(() => `Bearer ${STORED_CREDENTIAL}`));
  assertEquals(logged(logs), [event("sync_complete", { connection_id: CONNECTION_ID, ...SYNCED, cleanup: NO_CLEANUP })]);
});

Deno.test("people-cloner-connection: sync of a person People Cloner no longer lists revokes them and counts them unavailable", async () => {
  const known = [{ external_person_id: PERSON_ID }, { external_person_id: GONE_PERSON_ID }];
  const { response, requests } = await fn.call(connectionRequest({ action: "sync", team_id: TEAM_ID }), routes({ known }));
  assertEquals(response.status, 200);
  const body: unknown = await response.json();
  assertEquals(isRecord(body) ? body["sync"] : body, { ...SYNCED, unavailableCount: 1 });
  assertEquals(sent(requests, "POST", "rpc/people_profile_record_revocations"), [{
    p_connection_id: CONNECTION_ID,
    p_person_ids: [GONE_PERSON_ID],
    p_trigger: "absent_from_list",
    p_connection_revoked: false,
  }]);
});

Deno.test("people-cloner-connection: sync without a connection is 404, and of a revoked one is 409, before the token is read", async () => {
  const none = await fn.call(connectionRequest({ action: "sync", team_id: TEAM_ID }), routes({ connection: () => null }));
  assertEquals(none.response.status, 404);
  assertEquals(await none.response.json(), { error: "No People Cloner connection for this team." });
  assertEquals(summary(none.requests), [AUTH, MEMBER, MANAGER, LOAD]);

  const revoked = await fn.call(connectionRequest({ action: "sync", team_id: TEAM_ID }), routes({ connection: () => connectionRow({ status: "revoked" }) }));
  assertEquals(revoked.response.status, 409);
  assertEquals(await revoked.response.json(), { error: "The stored token was rejected. Reconnect with a new token." });
  assertEquals(summary(revoked.requests), [AUTH, MEMBER, MANAGER, LOAD]);
});

Deno.test("people-cloner-connection: sync with no stored token, or one that won't decrypt, marks the connection errored and is 409", async () => {
  const other = await encryptCredential("pc_live_otherToken1234567890", ENCRYPTION_KEY);
  const secrets: Route["respond"][] = [
    () => Response.json([]),
    () => Response.json([{ credential_ciphertext: other.ciphertext, credential_iv: storedSecret.iv }]),
    postgrestError("permission denied for table people_profile_connection_secrets"),
  ];
  for (const secret of secrets) {
    const { response, requests, logs } = await fn.call(connectionRequest({ action: "sync", team_id: TEAM_ID }), routes({ secret }));
    assertEquals(response.status, 409);
    assertEquals(await response.json(), { error: "The stored token could not be read. Reconnect the integration." });
    assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LOAD, READ_SECRET, UPDATE_CONNECTION]);
    assertEquals(bodyOf(requests.at(-1)), { status: "error", last_error_code: "credential_unavailable" });
    assertEquals(logs, []);
  }
});

Deno.test("people-cloner-connection: disconnect revokes every known person, deletes the token and marks the connection disconnected", async () => {
  const before = Date.now();
  const known = [{ external_person_id: PERSON_ID }, { external_person_id: GONE_PERSON_ID }];
  const { response, requests, logs } = await fn.call(
    connectionRequest({ action: "disconnect", team_id: TEAM_ID }),
    routes({ known, revocations: () => Response.json(2) }),
  );
  const after = Date.now();
  assertEquals(response.status, 200);
  assertEquals(await response.json(), {
    ok: true,
    people_marked_unavailable: 2,
    upstream_revoked: false,
    notice:
      "The stored token and all synchronized profile files were deleted here. Revoke the token in People Cloner's Integrations page to disable it completely.",
  });
  assertEquals(summary(requests), [
    AUTH,
    MEMBER,
    MANAGER,
    LOAD,
    `GET ${REST}/people_profiles?select=external_person_id&connection_id=eq.${CONNECTION_ID}`,
    `POST ${REST}/rpc/people_profile_record_revocations`,
    `DELETE ${REST}/people_profile_connection_secrets?connection_id=eq.${CONNECTION_ID}`,
    UPDATE_CONNECTION,
    CLEANUP,
  ]);
  assertEquals(bodyOf(requests[5]), {
    p_connection_id: CONNECTION_ID,
    p_person_ids: [PERSON_ID, GONE_PERSON_ID],
    p_trigger: "disconnect",
    p_connection_revoked: false,
  });
  const update = bodyOf(requests[7]);
  const updatedAt = Date.parse(String(update["updated_at"]));
  assert(updatedAt >= before && updatedAt <= after, String(update["updated_at"]));
  assertEquals({ ...update, updated_at: "NOW" }, { status: "disconnected", token_prefix: null, last_error_code: null, updated_at: "NOW" });
  assertEquals(logged(logs), [event("disconnected", {
    team_id: TEAM_ID,
    connection_id: CONNECTION_ID,
    people_marked_unavailable: 2,
    cleanup: NO_CLEANUP,
  })]);
});

Deno.test("people-cloner-connection: disconnect without a connection is 404", async () => {
  const { response, requests } = await fn.call(connectionRequest({ action: "disconnect", team_id: TEAM_ID }), routes({ connection: () => null }));
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: "No People Cloner connection for this team." });
  assertEquals(summary(requests), [AUTH, MEMBER, MANAGER, LOAD]);
});

Deno.test("people-cloner-connection: a failed revocation or connection update during disconnect is not checked", async () => {
  const { response, requests } = await fn.call(
    connectionRequest({ action: "disconnect", team_id: TEAM_ID }),
    routes({ revocations: postgrestError("boom", "P0001"), updateConnection: postgrestError("permission denied") }),
  );
  assertEquals(response.status, 200);
  const body: unknown = await response.json();
  assertEquals(isRecord(body) ? [body["ok"], body["people_marked_unavailable"]] : body, [true, 0]);
  assertEquals(requests.length, 9);
});

Deno.test("people-cloner-connection: a failed token delete during disconnect still marks the connection disconnected, runs the cleanup and answers 200", async () => {
  const { response, requests, logs } = await fn.call(
    connectionRequest({ action: "disconnect", team_id: TEAM_ID }),
    routes({ deleteSecret: postgrestError("permission denied for table people_profile_connection_secrets") }),
  );
  assertEquals(response.status, 200);
  const body: unknown = await response.json();
  assertEquals(isRecord(body) ? [body["ok"], body["people_marked_unavailable"]] : body, [true, 1]);
  assertEquals(summary(requests).slice(-3), [
    `DELETE ${REST}/people_profile_connection_secrets?connection_id=eq.${CONNECTION_ID}`,
    UPDATE_CONNECTION,
    CLEANUP,
  ]);
  assertEquals(bodyOf(requests[7])["status"], "disconnected");
  assertEquals(logged(logs), [event("disconnected", {
    team_id: TEAM_ID,
    connection_id: CONNECTION_ID,
    people_marked_unavailable: 1,
    cleanup: NO_CLEANUP,
  })]);
});
