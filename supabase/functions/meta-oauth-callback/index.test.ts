// Pins what meta-oauth-callback does today: Meta's browser redirect lands here
// with no Supabase JWT, and every answer is a 302 back to APP_URL with a
// `meta=` code, except missing Meta settings, which are a plain 500. An error
// from Meta, or a missing code or state, is refused before any request. The
// state is consumed by its SHA-256 through consume_meta_oauth_state, a team
// state is re-checked against the team's owner, and then the code is
// exchanged, the token lengthened (falling back to the short one), and the
// Meta user, permissions and Pages read. The connection is updated or
// inserted, its user token stored encrypted after the old one is deleted,
// each Page (and its Instagram account) updated or inserted with its own
// encrypted Page token, and every account not seen is marked revoked. A
// missing required scope saves the connection as reconnect_required with no
// account able to publish. Each failure redirects with its code and logs only
// a status, an error code or a database message. The database and Meta's
// Graph API are faked at fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { decryptToken } from "../_shared/metaCrypto.ts";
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
const USER_ID = "5e6f7081-92a3-4b45-8c67-a8b9c0d1e2f3";
const TEAM_ID = "6f708192-a3b4-4c56-9d78-b9c0d1e2f3a4";
const CONNECTION_ID = "708192a3-b4c5-4d67-8e89-c0d1e2f3a4b5";
const PAGE_ACCOUNT_ID = "8192a3b4-c5d6-4e78-9f90-d1e2f3a4b5c6";
const IG_ACCOUNT_ID = "92a3b4c5-d6e7-4f89-a0a1-e2f3a4b5c6d7";
const STATE = "c3RhdGUtZnJvbS10aGUtc3RhcnQtZnVuY3Rpb24tMTIz";
const CODE = "meta-authorization-code";
const SHORT_TOKEN = "short-lived-user-token";
const LONG_TOKEN = "long-lived-user-token";
const META_USER_ID = "10203040506070";
const PAGE_ID = "111122223333444";
const PAGE_TOKEN = "facebook-page-token";
const IG_ID = "17841400000000001";
const SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"];

const fn = await loadFunction("meta-oauth-callback", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Row {
  return typeof value === "object" && value !== null;
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function callbackRequest(query: Record<string, string> = { code: CODE, state: STATE }) {
  return new Request(`${URL_BASE}/functions/v1/meta-oauth-callback?${new URLSearchParams(query).toString()}`);
}

/** The consumed state row consume_meta_oauth_state returns. */
function stateRow(overrides: Row = {}): Row {
  return {
    id: "a3b4c5d6-e7f8-4a9b-b1c2-f3a4b5c6d7e8",
    state_hash: "",
    user_id: USER_ID,
    team_id: null,
    return_path: "/settings/integrations",
    expires_at: "2026-11-29T12:10:00Z",
    consumed_at: "2026-11-29T12:01:00Z",
    created_at: "2026-11-29T12:00:00Z",
    ...overrides,
  };
}

/** PostgREST's error body. */
function postgrestError(message: string, code = "42501", status = 400) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

/** The Graph API's error answer. */
function graphError(status: number, code: number, message: string, type = "OAuthException") {
  return () => Response.json({ error: { message, type, code, fbtrace_id: "AbCdEfGh" } }, { status });
}

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });

const GRANTED = SCOPES.map((permission) => ({ permission, status: "granted" }));
const PAGE = {
  id: PAGE_ID,
  name: "Corner Bakery",
  access_token: PAGE_TOKEN,
  tasks: ["ANALYZE", "ADVERTISE", "MODERATE", "CREATE_CONTENT", "MANAGE"],
  instagram_business_account: { id: IG_ID },
  picture: { data: { url: "https://scontent.example/page.jpg" } },
};

interface World {
  consume?: Route["respond"];
  team?: Route["respond"];
  code?: Route["respond"];
  long?: Route["respond"];
  me?: Route["respond"];
  permissions?: Route["respond"];
  accounts?: Route["respond"];
  instagram?: Route["respond"];
  /** The live connection lookup. */
  existing?: Route["respond"];
  updateConnection?: Route["respond"];
  insertConnection?: Route["respond"];
  deleteCredentials?: Route["respond"];
  insertCredential?: Route["respond"];
  /** The lookup of one account, by platform. */
  existingAccount?: (platform: string) => Response;
  updateAccount?: Route["respond"];
  insertAccount?: Route["respond"];
}

function routes(world: World = {}): Route[] {
  const rest = (method: string, path: string, respond: Route["respond"]): Route => ({ method, url: `${REST}/${path}`, respond });
  const graph = (path: string, respond: Route["respond"]): Route => ({ method: "GET", url: `${GRAPH}/${path}`, respond });
  return [
    rest("POST", "rpc/consume_meta_oauth_state", world.consume ?? (() => Response.json([stateRow()]))),
    rest("GET", "teams", world.team ?? (() => Response.json([{ owner_id: USER_ID }]))),
    graph("oauth/access_token", (request) => {
      const long = new URL(request.url).searchParams.get("grant_type") === "fb_exchange_token";
      if (long) return (world.long ?? (() => Response.json({ access_token: LONG_TOKEN, token_type: "bearer", expires_in: 5183944 })))(request);
      return (world.code ?? (() => Response.json({ access_token: SHORT_TOKEN, token_type: "bearer", expires_in: 5183944 })))(request);
    }),
    graph("me", world.me ?? (() => Response.json({ id: META_USER_ID, name: "Pat Example" }))),
    graph("me/permissions", world.permissions ?? (() => Response.json({ data: GRANTED }))),
    graph("me/accounts", world.accounts ?? (() => Response.json({ data: [PAGE], paging: { cursors: { before: "QVFI", after: "QVFJ" } } }))),
    graph(
      IG_ID,
      world.instagram ??
        (() => Response.json({ id: IG_ID, username: "cornerbakery", name: "Corner Bakery IG", profile_picture_url: "https://scontent.example/ig.jpg" })),
    ),
    rest("GET", "meta_connections", world.existing ?? (() => Response.json([]))),
    rest("PATCH", "meta_connections", world.updateConnection ?? noContent),
    rest("POST", "meta_connections", world.insertConnection ?? (() => Response.json({ id: CONNECTION_ID }, { status: 201 }))),
    rest("DELETE", "meta_credentials", world.deleteCredentials ?? noContent),
    rest("POST", "meta_credentials", world.insertCredential ?? created),
    rest("GET", "meta_accounts", (request) => {
      const platform = (new URL(request.url).searchParams.get("platform") ?? "").replace(/^eq\./, "");
      return (world.existingAccount ?? (() => Response.json([])))(platform);
    }),
    rest("PATCH", "meta_accounts", world.updateAccount ?? noContent),
    rest("POST", "meta_accounts", world.insertAccount ?? (async (request) => {
      const body: unknown = await request.json();
      const id = isRecord(body) && body["platform"] === "instagram" ? IG_ACCOUNT_ID : PAGE_ACCOUNT_ID;
      return Response.json({ id }, { status: 201 });
    })),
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

/** The request bodies sent with this method to this table, in order. */
function sent(requests: RecordedRequest[], method: string, table: string): Row[] {
  return requests.filter((r) => r.method === method && new URL(r.url).pathname === `/rest/v1/${table}`).map(bodyOf);
}

/** Checks each of these timestamps lies in [from, to] and puts NOW in its place. */
function stamped(row: Row, keys: string[], from: number, to: number): Row {
  const out: Row = { ...row };
  for (const key of keys) {
    const at = Date.parse(String(row[key]));
    assert(at >= from && at <= to, `${key}: ${String(row[key])}`);
    out[key] = "NOW";
  }
  return out;
}

function location(response: Response): string | null {
  return response.headers.get("Location");
}

const failed = (code: string, path = "/settings") => `${APP_URL}${path}?meta=${code}`;
const connected = (path = "/settings/integrations") => `${APP_URL}${path}?meta=connected&connection_id=${CONNECTION_ID}`;

const CONSUME = `POST ${REST}/rpc/consume_meta_oauth_state`;
const TEAM = `GET ${REST}/teams?select=owner_id&id=eq.${TEAM_ID}`;
const EXCHANGE_CODE =
  `GET ${GRAPH}/oauth/access_token?client_id=meta-app-id&client_secret=meta-app-secret&redirect_uri=${APP_URL}/meta/callback&code=${CODE}`;
const LENGTHEN = (token: string) =>
  `GET ${GRAPH}/oauth/access_token?grant_type=fb_exchange_token&client_id=meta-app-id&client_secret=meta-app-secret&fb_exchange_token=${token}`;
const ME = `GET ${GRAPH}/me?fields=id,name`;
const PERMISSIONS = `GET ${GRAPH}/me/permissions`;
const ACCOUNTS = `GET ${GRAPH}/me/accounts?fields=id,name,access_token,tasks,instagram_business_account,picture{url}&limit=100`;
const INSTAGRAM = `GET ${GRAPH}/${IG_ID}?fields=id,username,name,profile_picture_url`;
const FIND_CONNECTION = (team = "team_id=is.null") =>
  `GET ${REST}/meta_connections?select=id&user_id=eq.${USER_ID}&meta_user_id=eq.${META_USER_ID}&status=in.(active,reconnect_required)&${team}`;
const INSERT_CONNECTION = `POST ${REST}/meta_connections?select=id`;
const UPDATE_CONNECTION = `PATCH ${REST}/meta_connections?id=eq.${CONNECTION_ID}`;
const DELETE_USER_CREDENTIAL =
  `DELETE ${REST}/meta_credentials?connection_id=eq.${CONNECTION_ID}&credential_kind=eq.facebook_user&meta_account_id=is.null`;
const INSERT_CREDENTIAL = `POST ${REST}/meta_credentials`;
const FIND_PAGE =
  `GET ${REST}/meta_accounts?select=id,is_selected&connection_id=eq.${CONNECTION_ID}&platform=eq.facebook_page&external_account_id=eq.${PAGE_ID}`;
const FIND_IG = `GET ${REST}/meta_accounts?select=id&connection_id=eq.${CONNECTION_ID}&platform=eq.instagram&external_account_id=eq.${IG_ID}`;
const INSERT_ACCOUNT = `POST ${REST}/meta_accounts?select=id`;
const UPDATE_ACCOUNT = (id: string) => `PATCH ${REST}/meta_accounts?id=eq.${id}`;
const DELETE_PAGE_CREDENTIAL = (id = PAGE_ACCOUNT_ID) => `DELETE ${REST}/meta_credentials?connection_id=eq.${CONNECTION_ID}&meta_account_id=eq.${id}`;
const REVOKE_UNSEEN = (ids: string[]) =>
  `PATCH ${REST}/meta_accounts?connection_id=eq.${CONNECTION_ID}&id=not.in.(${ids.map((id) => `"${id}"`).join(",")})`;

const META_READS = [EXCHANGE_CODE, LENGTHEN(SHORT_TOKEN), ME, PERMISSIONS, ACCOUNTS];
const SAVE_CONNECTION = [FIND_CONNECTION(), INSERT_CONNECTION, DELETE_USER_CREDENTIAL, INSERT_CREDENTIAL];
const SAVE_PAGE = [FIND_PAGE, INSERT_ACCOUNT, DELETE_PAGE_CREDENTIAL(), INSERT_CREDENTIAL, INSTAGRAM, FIND_IG, INSERT_ACCOUNT];
const FRESH = [CONSUME, ...META_READS, ...SAVE_CONNECTION, ...SAVE_PAGE, REVOKE_UNSEEN([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID])];

Deno.test("meta-oauth-callback: missing Meta settings are a plain 500 and nothing is called", async () => {
  const unconfigured = await loadFunction("meta-oauth-callback", { ...ENV, META_OAUTH_REDIRECT_URI: "" });
  const { response, requests, logs } = await unconfigured.call(callbackRequest(), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.text(), "Meta integration not configured.");
  assertEquals(requests, []);
  assertEquals(logged(logs), [["error", "meta-oauth-callback: config missing", "Meta configuration missing: META_OAUTH_REDIRECT_URI"]]);
});

Deno.test("meta-oauth-callback: an error from Meta, or a missing code or state, redirects to /settings before any request", async () => {
  const cases: [Record<string, string>, string][] = [
    [{ error: "access_denied", error_reason: "user_denied", state: STATE }, "denied"],
    [{ error: "server_error", code: CODE, state: STATE }, "error"],
    [{ state: STATE }, "invalid_request"],
    [{ code: CODE }, "invalid_request"],
    [{}, "invalid_request"],
  ];
  for (const [query, code] of cases) {
    const { response, requests } = await fn.call(callbackRequest(query), routes());
    assertEquals(response.status, 302, JSON.stringify(query));
    assertEquals(location(response), failed(code));
    assertEquals(await response.text(), "");
    assertEquals(requests, []);
  }
});

Deno.test("meta-oauth-callback: a fresh connection is saved with its tokens encrypted, its Page and Instagram account, and redirects connected", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(callbackRequest(), routes());
  const after = Date.now();
  assertEquals(response.status, 302);
  assertEquals(location(response), connected());
  assertEquals(summary(requests), FRESH);
  assertEquals(logs, []);

  assertEquals(bodyOf(requests[0]), { _state_hash: await sha256Hex(STATE) });
  for (const request of requests.filter((r) => r.url.startsWith(URL_BASE))) {
    assertEquals([request.headers["authorization"], request.headers["apikey"]], ["Bearer service-role-key", "service-role-key"]);
  }
  const graphCalls = requests.filter((r) => r.url.startsWith(GRAPH));
  assertEquals(graphCalls.map((r) => r.headers["authorization"]), [
    undefined,
    undefined,
    `Bearer ${LONG_TOKEN}`,
    `Bearer ${LONG_TOKEN}`,
    `Bearer ${LONG_TOKEN}`,
    `Bearer ${PAGE_TOKEN}`,
  ]);

  const [connection] = sent(requests, "POST", "meta_connections");
  const expiry = Date.parse(String(connection?.["token_expires_at"]));
  assert(expiry >= before + 5183944_000 && expiry <= after + 5183944_000, String(connection?.["token_expires_at"]));
  assertEquals(stamped(connection ?? {}, ["token_expires_at", "last_validated_at"], before, after + 5183944_000), {
    user_id: USER_ID,
    team_id: null,
    meta_user_id: META_USER_ID,
    meta_display_name: "Pat Example",
    granted_scopes: SCOPES,
    declined_scopes: [],
    status: "active",
    token_expires_at: "NOW",
    last_validated_at: "NOW",
    disconnected_at: null,
  });

  const credentials = sent(requests, "POST", "meta_credentials");
  assertEquals(credentials.map((c) => Object.keys(c)), credentials.map(() => [
    "connection_id",
    "meta_account_id",
    "credential_kind",
    "token_ciphertext",
    "token_iv",
    "token_expires_at",
    "encryption_version",
  ]));
  assertEquals(
    credentials.map((c) => [c["connection_id"], c["meta_account_id"], c["credential_kind"], c["token_expires_at"], c["encryption_version"]]),
    [
      [CONNECTION_ID, null, "facebook_user", connection?.["token_expires_at"], 1],
      [CONNECTION_ID, PAGE_ACCOUNT_ID, "facebook_page", null, 1],
    ],
  );
  const plaintexts = await Promise.all(
    credentials.map((c) => decryptToken(String(c["token_ciphertext"]), String(c["token_iv"]), ENCRYPTION_KEY)),
  );
  assertEquals(plaintexts, [LONG_TOKEN, PAGE_TOKEN]);
  assert(!requests.some((r) => r.url.startsWith(URL_BASE) && (r.body.includes(LONG_TOKEN) || r.body.includes(PAGE_TOKEN))));

  const accounts = sent(requests, "POST", "meta_accounts").map((a) => stamped(a, ["last_validated_at"], before, after));
  assertEquals(accounts, [
    {
      connection_id: CONNECTION_ID,
      platform: "facebook_page",
      external_account_id: PAGE_ID,
      facebook_page_id: PAGE_ID,
      instagram_user_id: null,
      account_name: "Corner Bakery",
      username: null,
      account_type: "page",
      profile_picture_url: "https://scontent.example/page.jpg",
      tasks: PAGE.tasks,
      can_publish: true,
      status: "active",
      last_validated_at: "NOW",
      is_selected: false,
    },
    {
      connection_id: CONNECTION_ID,
      platform: "instagram",
      external_account_id: IG_ID,
      facebook_page_id: PAGE_ID,
      instagram_user_id: IG_ID,
      account_name: "Corner Bakery IG",
      username: "cornerbakery",
      account_type: "business",
      profile_picture_url: "https://scontent.example/ig.jpg",
      tasks: PAGE.tasks,
      can_publish: true,
      status: "active",
      last_validated_at: "NOW",
      is_selected: false,
    },
  ]);
  assertEquals(stamped(bodyOf(requests.at(-1)), ["last_validated_at"], before, after), {
    status: "revoked",
    can_publish: false,
    is_selected: false,
    last_validated_at: "NOW",
  });
});

Deno.test("meta-oauth-callback: an existing connection and accounts are updated in place, keeping their selection", async () => {
  const world: World = {
    existing: () => Response.json([{ id: CONNECTION_ID }]),
    existingAccount: (platform) =>
      Response.json([platform === "instagram" ? { id: IG_ACCOUNT_ID } : { id: PAGE_ACCOUNT_ID, is_selected: true }]),
  };
  const { response, requests } = await fn.call(callbackRequest(), routes(world));
  assertEquals(location(response), connected());
  assertEquals(summary(requests), [
    CONSUME,
    ...META_READS,
    FIND_CONNECTION(),
    UPDATE_CONNECTION,
    DELETE_USER_CREDENTIAL,
    INSERT_CREDENTIAL,
    FIND_PAGE,
    UPDATE_ACCOUNT(PAGE_ACCOUNT_ID),
    DELETE_PAGE_CREDENTIAL(),
    INSERT_CREDENTIAL,
    INSTAGRAM,
    FIND_IG,
    UPDATE_ACCOUNT(IG_ACCOUNT_ID),
    REVOKE_UNSEEN([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID]),
  ]);
  const updates = requests.filter((r) => r.method === "PATCH").map(bodyOf);
  assertEquals(updates.map((u) => "is_selected" in u), [false, false, false, true]);
  assertEquals(updates[0]?.["status"], "active");
});

Deno.test("meta-oauth-callback: a team state is re-checked against the team's owner and saved for the team", async () => {
  const consume = () => Response.json([stateRow({ team_id: TEAM_ID, return_path: "/settings" })]);
  const { response, requests } = await fn.call(callbackRequest(), routes({ consume }));
  assertEquals(location(response), connected("/settings"));
  assertEquals(summary(requests).slice(0, 8), [CONSUME, TEAM, ...META_READS, FIND_CONNECTION(`team_id=eq.${TEAM_ID}`)]);
  assertEquals(sent(requests, "POST", "meta_connections")[0]?.["team_id"], TEAM_ID);
});

Deno.test("meta-oauth-callback: a team the caller no longer owns, or that can't be read, redirects to the state's return path", async () => {
  const consume = () => Response.json([stateRow({ team_id: TEAM_ID })]);
  const cases: [Route["respond"], string, unknown[][]][] = [
    [() => Response.json([{ owner_id: "b4c5d6e7-f8a9-4b0c-82d3-a4b5c6d7e8f9" }]), "not_team_owner", []],
    [() => Response.json([]), "state_invalid", [["error", "oauth-callback: team lookup failed", undefined]]],
    [postgrestError("permission denied for table teams"), "state_invalid", [[
      "error",
      "oauth-callback: team lookup failed",
      "permission denied for table teams",
    ]]],
  ];
  for (const [team, code, logLines] of cases) {
    const { response, requests, logs } = await fn.call(callbackRequest(), routes({ consume, team }));
    assertEquals(location(response), failed(code, "/settings/integrations"));
    assertEquals(summary(requests), [CONSUME, TEAM]);
    assertEquals(logged(logs), logLines);
  }
});

Deno.test("meta-oauth-callback: a state the RPC can't consume, or that it returns no row for, redirects before Meta is asked", async () => {
  const cases: [Route["respond"], string, unknown[][]][] = [
    [() => Response.json([]), "state_invalid", []],
    [() => Response.json(null), "state_invalid", []],
    [postgrestError("function consume_meta_oauth_state does not exist", "42883", 404), "state_lock_failed", [[
      "error",
      "oauth-callback: state consume rpc failed",
      "function consume_meta_oauth_state does not exist",
    ]]],
  ];
  for (const [consume, code, logLines] of cases) {
    const { response, requests, logs } = await fn.call(callbackRequest(), routes({ consume }));
    assertEquals(location(response), failed(code));
    assertEquals(summary(requests), [CONSUME]);
    assertEquals(logged(logs), logLines);
  }
});

Deno.test("meta-oauth-callback: a stored return path that isn't allowed redirects to /settings", async () => {
  const consume = () => Response.json([stateRow({ return_path: "https://evil.example" })]);
  const { response } = await fn.call(callbackRequest(), routes({ consume }));
  assertEquals(location(response), connected("/settings"));
});

Deno.test("meta-oauth-callback: a refused code exchange redirects token_exchange_failed, logging Meta's status and code", async () => {
  const cases: [Route["respond"], unknown[]][] = [
    [graphError(400, 100, "Invalid verification code format."), [400, "100"]],
    [() => Response.json({ token_type: "bearer" }), [200, undefined]],
    [() => Promise.reject(new TypeError("error sending request")), [0, undefined]],
  ];
  for (const [code, logArgs] of cases) {
    const { response, requests, logs } = await fn.call(callbackRequest(), routes({ code }));
    assertEquals(location(response), failed("token_exchange_failed", "/settings/integrations"));
    assertEquals(summary(requests), [CONSUME, EXCHANGE_CODE]);
    assertEquals(logged(logs), [["error", "oauth-callback: code exchange failed", ...logArgs]]);
  }
});

Deno.test("meta-oauth-callback: when the token can't be lengthened the short one is used, with no expiry", async () => {
  const longs: Route["respond"][] = [graphError(400, 190, "Invalid OAuth access token."), () => Response.json({ token_type: "bearer" })];
  for (const long of longs) {
    const { response, requests } = await fn.call(callbackRequest(), routes({ long }));
    assertEquals(location(response), connected());
    const graphCalls = requests.filter((r) => r.url.startsWith(GRAPH) && !r.url.includes("/oauth/"));
    assertEquals(graphCalls.slice(0, 3).map((r) => r.headers["authorization"]), graphCalls.slice(0, 3).map(() => `Bearer ${SHORT_TOKEN}`));
    assertEquals(sent(requests, "POST", "meta_connections")[0]?.["token_expires_at"], null);
    const [userCredential] = sent(requests, "POST", "meta_credentials");
    assertEquals(userCredential?.["token_expires_at"], null);
    assertEquals(await decryptToken(String(userCredential?.["token_ciphertext"]), String(userCredential?.["token_iv"]), ENCRYPTION_KEY), SHORT_TOKEN);
  }
});

Deno.test("meta-oauth-callback: a long token without expires_in is stored with no expiry", async () => {
  const long = () => Response.json({ access_token: LONG_TOKEN, token_type: "bearer" });
  const { requests } = await fn.call(callbackRequest(), routes({ long }));
  assertEquals(sent(requests, "POST", "meta_connections")[0]?.["token_expires_at"], null);
});

Deno.test("meta-oauth-callback: failed identity, permission or Page reads redirect with their code before anything is saved", async () => {
  const cases: [World, string, string[], unknown[]][] = [
    [{ me: graphError(400, 190, "Error validating access token") }, "identity_failed", META_READS.slice(0, 3), [
      "oauth-callback: /me failed",
      400,
      "190",
    ]],
    [{ me: () => Response.json({ name: "Nobody" }) }, "identity_failed", META_READS.slice(0, 3), ["oauth-callback: /me failed", 200, undefined]],
    [{ permissions: graphError(500, 2, "Service temporarily unavailable", "OAuthException") }, "permissions_failed", META_READS.slice(0, 4), [
      "oauth-callback: /me/permissions failed",
      500,
      "2",
    ]],
    [{ accounts: graphError(403, 10, "Permission denied") }, "accounts_failed", META_READS, [
      "oauth-callback: /me/accounts failed",
      403,
      "10",
    ]],
  ];
  for (const [world, code, reads, logLine] of cases) {
    const { response, requests, logs } = await fn.call(callbackRequest(), routes(world));
    assertEquals(location(response), failed(code, "/settings/integrations"), code);
    assertEquals(summary(requests), [CONSUME, ...reads]);
    assertEquals(logged(logs), [["error", ...logLine]]);
  }
});

Deno.test("meta-oauth-callback: a missing required scope saves the connection as reconnect_required with nothing able to publish", async () => {
  const permissions = () =>
    Response.json({
      data: [
        ...GRANTED.filter((p) => p.permission !== "instagram_content_publish"),
        { permission: "instagram_content_publish", status: "declined" },
        { permission: "email", status: "expired" },
      ],
    });
  const { response, requests } = await fn.call(callbackRequest(), routes({ permissions }));
  assertEquals(location(response), connected());
  const [connection] = sent(requests, "POST", "meta_connections");
  assertEquals(connection?.["status"], "reconnect_required");
  assertEquals(connection?.["granted_scopes"], SCOPES.slice(0, 4));
  assertEquals(connection?.["declined_scopes"], ["instagram_content_publish", "email"]);
  assertEquals(sent(requests, "POST", "meta_accounts").map((a) => a["can_publish"]), [false, false]);
});

Deno.test("meta-oauth-callback: a Page without a publishing task is saved unable to publish, and one without tasks or picture gets empty ones", async () => {
  const accounts = () =>
    Response.json({
      data: [
        { ...PAGE, tasks: ["ANALYZE", "advertise"] },
        { id: "555566667777888", name: "Bare Page", access_token: "bare-page-token" },
      ],
    });
  const insertAccount = async (request: Request) => {
    const body: unknown = await request.json();
    const id = isRecord(body) && body["platform"] === "instagram"
      ? IG_ACCOUNT_ID
      : isRecord(body) && body["external_account_id"] === PAGE_ID
      ? PAGE_ACCOUNT_ID
      : "c5d6e7f8-a9b0-4c1d-93e4-b5c6d7e8f9a0";
    return Response.json({ id }, { status: 201 });
  };
  const { response, requests } = await fn.call(callbackRequest(), routes({ accounts, insertAccount }));
  assertEquals(location(response), connected());
  const saved = sent(requests, "POST", "meta_accounts");
  assertEquals(saved.map((a) => [a["platform"], a["can_publish"], a["tasks"], a["profile_picture_url"]]), [
    ["facebook_page", false, ["ANALYZE", "advertise"], "https://scontent.example/page.jpg"],
    ["instagram", false, ["ANALYZE", "advertise"], "https://scontent.example/ig.jpg"],
    ["facebook_page", false, [], null],
  ]);
  assertEquals(summary(requests).at(-1), REVOKE_UNSEEN([PAGE_ACCOUNT_ID, IG_ACCOUNT_ID, "c5d6e7f8-a9b0-4c1d-93e4-b5c6d7e8f9a0"]));
  assertEquals(
    await Promise.all(
      sent(requests, "POST", "meta_credentials").map((c) => decryptToken(String(c["token_ciphertext"]), String(c["token_iv"]), ENCRYPTION_KEY)),
    ),
    [LONG_TOKEN, PAGE_TOKEN, "bare-page-token"],
  );
});

Deno.test("meta-oauth-callback: the Instagram name falls back to its username, then 'Instagram', and a failed read saves it bare", async () => {
  const cases: [Route["respond"], unknown[]][] = [
    [() => Response.json({ id: IG_ID, username: "cornerbakery" }), ["cornerbakery", "cornerbakery", null]],
    [() => Response.json({ id: IG_ID }), ["Instagram", null, null]],
    [graphError(400, 100, "Unsupported get request."), ["Instagram", null, null]],
  ];
  for (const [instagram, expected] of cases) {
    const { response, requests } = await fn.call(callbackRequest(), routes({ instagram }));
    assertEquals(location(response), connected());
    const ig = sent(requests, "POST", "meta_accounts").find((a) => a["platform"] === "instagram");
    assertEquals([ig?.["account_name"], ig?.["username"], ig?.["profile_picture_url"]], expected);
  }
});

Deno.test("meta-oauth-callback: with no Pages only the connection and user token are saved, and nothing is revoked", async () => {
  const { response, requests } = await fn.call(callbackRequest(), routes({ accounts: () => Response.json({ data: [] }) }));
  assertEquals(location(response), connected());
  assertEquals(summary(requests), [CONSUME, ...META_READS, ...SAVE_CONNECTION]);
});

Deno.test("meta-oauth-callback: every failed save redirects save_failed and logs only the database message", async () => {
  const denied = postgrestError("permission denied");
  const cases: [World, number, string][] = [
    [{ existing: denied }, 7, "oauth-callback: conn lookup failed"],
    [{ existing: () => Response.json([{ id: CONNECTION_ID }]), updateConnection: denied }, 8, "oauth-callback: conn update failed"],
    [{ insertConnection: denied }, 8, "oauth-callback: conn insert failed"],
    [{ deleteCredentials: denied }, 9, "oauth-callback: stale user cred delete failed"],
    [{ insertCredential: denied }, 10, "oauth-callback: user credential insert failed"],
    [{ existingAccount: () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 400 }) }, 11, "oauth-callback: page lookup failed"],
    [{ existingAccount: (platform) => Response.json(platform === "instagram" ? [] : [{ id: PAGE_ACCOUNT_ID, is_selected: false }]), updateAccount: denied }, 12, "oauth-callback: page update failed"],
    [{ insertAccount: denied }, 12, "oauth-callback: page insert failed"],
  ];
  for (const [world, count, logLine] of cases) {
    const { response, requests, logs } = await fn.call(callbackRequest(), routes(world));
    assertEquals(location(response), failed("save_failed", "/settings/integrations"), logLine);
    assertEquals(requests.length, count, logLine);
    assertEquals(logged(logs), [["error", logLine, "permission denied"]]);
  }
});

Deno.test("meta-oauth-callback: failed Page credential and Instagram saves redirect save_failed too", async () => {
  const denied = postgrestError("permission denied");
  // The user's credential is the first of each kind; the Page's is the second.
  const secondFails = (respond: Route["respond"]): Route["respond"] => {
    let calls = 0;
    return (request) => {
      calls += 1;
      return calls === 1 ? respond(request) : denied();
    };
  };
  const igOnly = (respond: Route["respond"]): Route["respond"] => async (request) => {
    const body: unknown = await request.clone().json();
    if (isRecord(body) && body["platform"] === "instagram") return denied();
    return respond(request);
  };
  const cases: [World, number, string][] = [
    [{ deleteCredentials: secondFails(noContent) }, 13, "oauth-callback: stale page cred delete failed"],
    [{ insertCredential: secondFails(created) }, 14, "oauth-callback: page credential insert failed"],
    [{ existingAccount: (platform) => platform === "instagram" ? denied() : Response.json([]) }, 16, "oauth-callback: ig lookup failed"],
    [{
      existingAccount: (platform) => Response.json(platform === "instagram" ? [{ id: IG_ACCOUNT_ID }] : []),
      updateAccount: denied,
    }, 17, "oauth-callback: ig update failed"],
    [{ insertAccount: igOnly(() => Response.json({ id: PAGE_ACCOUNT_ID }, { status: 201 })) }, 17, "oauth-callback: ig insert failed"],
  ];
  for (const [world, count, logLine] of cases) {
    const { response, requests, logs } = await fn.call(callbackRequest(), routes(world));
    assertEquals(location(response), failed("save_failed", "/settings/integrations"), logLine);
    assertEquals(requests.length, count, logLine);
    assertEquals(logged(logs), [["error", logLine, "permission denied"]]);
  }
});

Deno.test("meta-oauth-callback: a failed revoke of unseen accounts is logged and still redirects connected", async () => {
  const updateAccount = postgrestError("permission denied");
  const { response, requests, logs } = await fn.call(callbackRequest(), routes({ updateAccount }));
  assertEquals(location(response), connected());
  assertEquals(summary(requests), FRESH);
  assertEquals(logged(logs), [["error", "oauth-callback: revoke stale accounts failed", "permission denied"]]);
});
