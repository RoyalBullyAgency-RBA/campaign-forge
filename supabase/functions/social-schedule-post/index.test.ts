// Pins what social-schedule-post does today: it needs a signed-in user; it
// checks the payload, reads the image, accounts and connection as that user,
// checks the user may publish in the workspace, then writes the post and one
// target per destination with the service-role key, deletes the post when the
// targets can't be written, logs and notifies, and kicks
// social-publish-worker when the post is due now. Auth, the database and the
// worker are faked at fetch, behind the real Supabase client.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
};
const USER_ID = "af6e5173-8092-43b4-bfc0-5b6c7d8e9fa0";
const TEAM_ID = "e4b0a628-d5e7-48f9-a415-a0b1c2d3e4f5";
const CAMPAIGN_ID = "c18f7395-a2b4-45d6-91e2-7d8e9fa0b1c2";
const ASSET_ID = "d2908406-b3c5-46e7-a2f3-8e9fa0b1c2d3";
const IMAGE_ID = "b07f6284-91a3-44c5-80d1-6c7d8e9fa0b1";
const PAGE_ACCOUNT = "7c3b2e40-5d6f-4081-8c9d-2e3f4a5b6c7d";
const IG_ACCOUNT = "8d4c3f51-6e70-4192-9dae-3f4a5b6c7d8e";
const CONNECTION_ID = "9e5d4062-7f81-42a3-aebf-4a5b6c7d8e9f";
const POST_ID = "6b2a1d3f-4c5e-4f70-9b8c-1d2e3f4a5b6c";
const LATER = "2030-01-15T15:30:00.000Z";

const fn = await loadFunction("social-schedule-post", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function payload(overrides: Row = {}): Row {
  return {
    campaign_id: CAMPAIGN_ID,
    campaign_asset_id: ASSET_ID,
    campaign_asset_image_id: IMAGE_ID,
    title: "Spring launch",
    caption_snapshot: "Launch day #spring",
    ai_generated: true,
    scheduled_at: LATER,
    scheduled_timezone: "America/New_York",
    destinations: [{ meta_account_id: PAGE_ACCOUNT }, { meta_account_id: IG_ACCOUNT, caption_override: "IG caption" }],
    ...overrides,
  };
}

function scheduleRequest(body: unknown = payload(), authorization = "Bearer user-jwt") {
  return new Request(`${URL_BASE}/functions/v1/social-schedule-post`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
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
      email: "person@example.test",
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
      identities: [],
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
      is_anonymous: false,
    }),
};

function account(id: string, platform: string, overrides: Row = {}): Row {
  return {
    id,
    platform,
    account_name: platform === "instagram" ? "examplebakery" : "Example Bakery",
    can_publish: true,
    is_selected: true,
    status: "active",
    connection_id: CONNECTION_ID,
    ...overrides,
  };
}

interface World {
  image?: Row | null;
  accounts?: Row[];
  connection?: Row | null;
  team?: Row | null;
  member?: Row | null;
}

const rows = (row: Row | null | undefined) => Response.json(row ? [row] : []);
const created = () => new Response(null, { status: 201 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

function dbError(status: number, code: string, message: string) {
  return () => Response.json({ code, details: null, hint: null, message }, { status });
}

/** The database as PostgREST answers it: the world's rows for reads, every write succeeding. */
function routes(world: World = {}): Route[] {
  const image = world.image === undefined
    ? { id: IMAGE_ID, campaign_id: CAMPAIGN_ID, campaign_asset_id: ASSET_ID, file_path: `${USER_ID}/campaign/hero.PNG`, status: "completed" }
    : world.image;
  const accounts = world.accounts ?? [account(PAGE_ACCOUNT, "facebook_page"), account(IG_ACCOUNT, "instagram")];
  const connection = world.connection === undefined
    ? { id: CONNECTION_ID, team_id: null, user_id: USER_ID, status: "active", allow_team_admin_publishing: false }
    : world.connection;
  return [
    signedIn,
    rest("GET", "campaign_asset_images", () => rows(image)),
    rest("GET", "meta_accounts", () => Response.json(accounts)),
    rest("GET", "meta_connections", () => rows(connection)),
    rest("GET", "teams", () => rows(world.team)),
    rest("GET", "team_members", () => rows(world.member)),
    rest("POST", "social_posts", () => Response.json({ id: POST_ID }, { status: 201 })),
    rest("DELETE", "social_posts", () => new Response(null, { status: 204 })),
    rest("POST", "social_post_targets", created),
    rest("POST", "activity_logs", created),
    rest("POST", "notifications", created),
  ];
}

const worker: Route = {
  method: "POST",
  url: `${URL_BASE}/functions/v1/social-publish-worker`,
  respond: () => Response.json({ correlation_id: "spw_x_y", claimed: 0, processed: 0, results: [], duration_ms: 3 }),
};

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(requests: RecordedRequest[], method: string, path: string): unknown[] {
  return requests
    .filter((r) => r.method === method && new URL(r.url).pathname === path)
    .map((r): unknown => JSON.parse(r.body));
}

const READS = [
  `GET ${URL_BASE}/auth/v1/user`,
  `GET ${URL_BASE}/rest/v1/campaign_asset_images?select=id,campaign_id,campaign_asset_id,file_path,status&id=eq.${IMAGE_ID}`,
  `GET ${URL_BASE}/rest/v1/meta_accounts?select=id,platform,account_name,can_publish,is_selected,status,connection_id&id=in.(${PAGE_ACCOUNT},${IG_ACCOUNT})`,
  `GET ${URL_BASE}/rest/v1/meta_connections?select=id,team_id,user_id,status,allow_team_admin_publishing&id=eq.${CONNECTION_ID}`,
];

async function expectError(request: Request, routeList: Route[], status: number, error: string, reads: number) {
  const { response, requests } = await fn.call(request, routeList);
  assertEquals(await response.json(), { error });
  assertEquals(response.status, status, error);
  assertEquals(summary(requests), READS.slice(0, reads), error);
}

Deno.test("social-schedule-post: a preflight request gets the CORS headers, another method 405, and nothing is called", async () => {
  const preflight = await fn.call(new Request(`${URL_BASE}/functions/v1/social-schedule-post`, { method: "OPTIONS" }));
  assertEquals(await preflight.response.text(), "ok");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  const get = await fn.call(new Request(`${URL_BASE}/functions/v1/social-schedule-post`, { method: "GET" }));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("social-schedule-post: without a bearer token it answers 401; a token auth rejects gets 401 too", async () => {
  await expectError(scheduleRequest(payload(), ""), [], 401, "Missing bearer token", 0);
  await expectError(scheduleRequest(payload(), "Basic abc"), [], 401, "Missing bearer token", 0);

  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () => Response.json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, { status: 403 }),
  };
  const { response, requests } = await fn.call(scheduleRequest(payload(), "Bearer not-a-jwt"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Invalid token" });
  assertEquals(requests.map((r) => [r.headers["authorization"], r.headers["apikey"]]), [["Bearer not-a-jwt", "anon-key"]]);
});

Deno.test("social-schedule-post: a payload that isn't JSON or misses a field answers 400 before any database read", async () => {
  const cases: [unknown, string][] = [
    ["not json", "Invalid JSON body"],
    [payload({ campaign_id: "" }), "Missing campaign/asset/image identifiers"],
    [payload({ campaign_asset_image_id: undefined }), "Missing campaign/asset/image identifiers"],
    [payload({ caption_snapshot: "   " }), "Caption is required"],
    [payload({ scheduled_timezone: "" }), "Missing scheduled_at or scheduled_timezone"],
    [payload({ destinations: [] }), "At least one destination is required"],
    [payload({ destinations: { meta_account_id: PAGE_ACCOUNT } }), "At least one destination is required"],
    [payload({ scheduled_at: "next tuesday" }), "Invalid scheduled_at"],
    [payload({ scheduled_at: new Date(Date.now() - 60_000).toISOString() }), "Cannot schedule in the past"],
  ];
  for (const [body, error] of cases) {
    await expectError(scheduleRequest(body), routes(), 400, error, 1);
  }
});

Deno.test("social-schedule-post: an image that is missing, not ready or from another asset is refused", async () => {
  const image = { id: IMAGE_ID, campaign_id: CAMPAIGN_ID, campaign_asset_id: ASSET_ID, file_path: "x.png", status: "completed" };
  await expectError(scheduleRequest(), routes({ image: null }), 404, "Selected image not found", 2);
  await expectError(scheduleRequest(), routes({ image: { ...image, status: "generating" } }), 400, "Selected image is not ready", 2);
  await expectError(scheduleRequest(), routes({ image: { ...image, file_path: null } }), 400, "Selected image is not ready", 2);
  await expectError(
    scheduleRequest(),
    routes({ image: { ...image, campaign_asset_id: "f0000000-0000-4000-8000-000000000000" } }),
    400,
    "Image does not belong to the given asset",
    2,
  );
});

Deno.test("social-schedule-post: accounts that can't be read, aren't all visible, can't publish or span connections are refused", async () => {
  await expectError(
    scheduleRequest(),
    [rest("GET", "meta_accounts", dbError(500, "57014", "statement timeout")), ...routes()],
    500,
    "Could not load Meta accounts",
    3,
  );
  await expectError(
    scheduleRequest(),
    routes({ accounts: [account(PAGE_ACCOUNT, "facebook_page")] }),
    403,
    "One or more Meta accounts are not accessible",
    3,
  );
  for (const ineligible of [{ can_publish: false }, { is_selected: false }, { status: "permission_missing" }]) {
    await expectError(
      scheduleRequest(),
      routes({ accounts: [account(PAGE_ACCOUNT, "facebook_page"), account(IG_ACCOUNT, "instagram", ineligible)] }),
      400,
      'Account "examplebakery" is not eligible for publishing',
      3,
    );
  }
  await expectError(
    scheduleRequest(),
    routes({
      accounts: [
        account(PAGE_ACCOUNT, "facebook_page"),
        account(IG_ACCOUNT, "instagram", { connection_id: "9e5d4062-7f81-42a3-aebf-000000000000" }),
      ],
    }),
    400,
    "All destinations must share a single Meta connection",
    3,
  );
});

Deno.test("social-schedule-post: a connection that is missing, inactive or of another workspace is refused", async () => {
  const connection = { id: CONNECTION_ID, team_id: null, user_id: USER_ID, status: "active", allow_team_admin_publishing: false };
  await expectError(scheduleRequest(), routes({ connection: null }), 403, "Meta connection is not accessible", 4);
  await expectError(
    scheduleRequest(),
    routes({ connection: { ...connection, status: "reconnect_required" } }),
    400,
    "Meta connection is not active — reconnect required",
    4,
  );
  await expectError(
    scheduleRequest(),
    routes({ connection: { ...connection, team_id: TEAM_ID } }),
    400,
    "Team/individual context does not match the Meta connection",
    4,
  );
  await expectError(
    scheduleRequest(payload({ team_id: TEAM_ID })),
    routes(),
    400,
    "Team/individual context does not match the Meta connection",
    4,
  );
});

Deno.test("social-schedule-post: in a team, the owner or an active admin the connection allows may publish; others get 403", async () => {
  const connection = { id: CONNECTION_ID, team_id: TEAM_ID, user_id: USER_ID, status: "active", allow_team_admin_publishing: false };
  const admin = { role: "admin", status: "active" };
  const cases: [World, boolean][] = [
    [{ connection, team: { owner_id: USER_ID } }, true],
    [{ connection: { ...connection, allow_team_admin_publishing: true }, team: { owner_id: "someone-else" }, member: admin }, true],
    [{ connection, team: { owner_id: "someone-else" }, member: admin }, false],
    [{ connection: { ...connection, allow_team_admin_publishing: true }, team: { owner_id: "someone-else" }, member: { ...admin, status: "invited" } }, false],
    [{ connection: { ...connection, allow_team_admin_publishing: true }, team: { owner_id: "someone-else" }, member: { ...admin, role: "member" } }, false],
    [{ connection: { ...connection, allow_team_admin_publishing: true }, team: null, member: null }, false],
  ];
  for (const [world, allowed] of cases) {
    const { response, requests } = await fn.call(scheduleRequest(payload({ team_id: TEAM_ID })), routes(world));
    const answer: unknown = await response.json();
    if (allowed) assertEquals(answer, { social_post_id: POST_ID, target_count: 2 });
    else assertEquals(answer, { error: "Not authorized to publish in this workspace" });
    const gate = requests.slice(4, 6);
    assertEquals(summary(gate).sort(), [
      `GET ${URL_BASE}/rest/v1/team_members?select=role,status&team_id=eq.${TEAM_ID}&user_id=eq.${USER_ID}`,
      `GET ${URL_BASE}/rest/v1/teams?select=owner_id&id=eq.${TEAM_ID}`,
    ]);
    assertEquals(gate.map((r) => r.headers["authorization"]), ["Bearer service-role-key", "Bearer service-role-key"]);
    if (!allowed) assertEquals(requests.length, 6);
  }
});

Deno.test("social-schedule-post: duplicate destinations and unknown time zones are refused after the workspace check", async () => {
  // Both destinations name one account, so one account is read: the counts match until the duplicate check.
  const { response, requests } = await fn.call(
    scheduleRequest(payload({ destinations: [{ meta_account_id: PAGE_ACCOUNT }, { meta_account_id: PAGE_ACCOUNT }] })),
    routes({ accounts: [account(PAGE_ACCOUNT, "facebook_page")] }),
  );
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "Duplicate destinations are not allowed" });
  assertEquals(summary(requests), [
    ...READS.slice(0, 2),
    `GET ${URL_BASE}/rest/v1/meta_accounts?select=id,platform,account_name,can_publish,is_selected,status,connection_id&id=in.(${PAGE_ACCOUNT})`,
    READS[3],
  ]);
  await expectError(
    scheduleRequest(payload({ scheduled_timezone: "Mars/Olympus_Mons" })),
    routes(),
    400,
    "Invalid IANA timezone: Mars/Olympus_Mons",
    4,
  );
});

Deno.test("social-schedule-post: a later post is written with one target per destination, logged and notified, and the worker isn't kicked", async () => {
  const { response, requests, logs } = await fn.call(scheduleRequest(), routes());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { social_post_id: POST_ID, target_count: 2 });
  assertEquals(summary(requests), [
    ...READS,
    `POST ${URL_BASE}/rest/v1/social_posts?select=id`,
    `POST ${URL_BASE}/rest/v1/social_post_targets?columns="social_post_id","meta_account_id","platform","caption_override","status","idempotency_key","next_attempt_at"`,
    `POST ${URL_BASE}/rest/v1/activity_logs`,
    `POST ${URL_BASE}/rest/v1/notifications`,
  ]);
  assertEquals(requests.map((r) => r.headers["authorization"]), [
    "Bearer user-jwt",
    "Bearer user-jwt",
    "Bearer user-jwt",
    "Bearer user-jwt",
    "Bearer service-role-key",
    "Bearer service-role-key",
    "Bearer service-role-key",
    "Bearer service-role-key",
  ]);
  assertEquals(bodyOf(requests, "POST", "/rest/v1/social_posts"), [{
    user_id: USER_ID,
    team_id: null,
    campaign_id: CAMPAIGN_ID,
    campaign_asset_id: ASSET_ID,
    campaign_asset_image_id: IMAGE_ID,
    title: "Spring launch",
    caption_snapshot: "Launch day #spring",
    media_bucket: "campaign-assets",
    media_path: `${USER_ID}/campaign/hero.PNG`,
    media_mime_type: "image/png",
    ai_generated: true,
    scheduled_at: LATER,
    scheduled_timezone: "America/New_York",
    status: "scheduled",
    created_by: USER_ID,
    updated_by: USER_ID,
  }]);
  const targets = bodyOf(requests, "POST", "/rest/v1/social_post_targets")[0];
  assert(Array.isArray(targets));
  const keys = targets.map((t: unknown) => isRecord(t) ? t["idempotency_key"] : t);
  for (const key of keys) assertMatch(String(key), /^[0-9a-f]{48}$/);
  assert(keys[0] !== keys[1]);
  assertEquals(targets.map((t: unknown) => isRecord(t) ? { ...t, idempotency_key: "<key>" } : t), [
    {
      social_post_id: POST_ID,
      meta_account_id: PAGE_ACCOUNT,
      platform: "facebook_page",
      caption_override: null,
      status: "scheduled",
      idempotency_key: "<key>",
      next_attempt_at: LATER,
    },
    {
      social_post_id: POST_ID,
      meta_account_id: IG_ACCOUNT,
      platform: "instagram",
      caption_override: "IG caption",
      status: "scheduled",
      idempotency_key: "<key>",
      next_attempt_at: LATER,
    },
  ]);
  assertEquals(bodyOf(requests, "POST", "/rest/v1/activity_logs"), [{
    actor_user_id: USER_ID,
    entity_type: "social_post",
    entity_id: POST_ID,
    action: "scheduled",
    metadata: {
      campaign_id: CAMPAIGN_ID,
      campaign_asset_id: ASSET_ID,
      destination_count: 2,
      scheduled_at: LATER,
      scheduled_timezone: "America/New_York",
      team_id: null,
    },
  }]);
  const local = new Date(LATER).toLocaleString("en-US", { timeZone: "America/New_York" });
  assertEquals(bodyOf(requests, "POST", "/rest/v1/notifications"), [{
    user_id: USER_ID,
    type: "social_post_scheduled",
    title: "Post scheduled",
    message: `Your post is scheduled for ${local} (America/New_York).`,
    data: { social_post_id: POST_ID, campaign_id: CAMPAIGN_ID },
  }]);
  assertEquals(logs, []);
});

Deno.test("social-schedule-post: the media type comes from the file's extension, JPEG when it is none of png, webp or gif", async () => {
  const cases: [string, string][] = [["a.webp", "image/webp"], ["a.GIF", "image/gif"], ["a.jpeg", "image/jpeg"], ["a", "image/jpeg"]];
  for (const [path, mime] of cases) {
    const image = { id: IMAGE_ID, campaign_id: CAMPAIGN_ID, campaign_asset_id: ASSET_ID, file_path: path, status: "completed" };
    const { requests } = await fn.call(scheduleRequest(), routes({ image }));
    const post = bodyOf(requests, "POST", "/rest/v1/social_posts")[0];
    assertEquals(isRecord(post) ? [post["media_path"], post["media_mime_type"]] : post, [path, mime]);
  }
});

Deno.test("social-schedule-post: a post due now kicks social-publish-worker with the internal secret, without waiting for it", async () => {
  const now = new Date().toISOString();
  const { response, requests } = await fn.call(scheduleRequest(payload({ scheduled_at: now })), [...routes(), worker]);
  assertEquals(await response.json(), { social_post_id: POST_ID, target_count: 2 });
  const kick = requests.at(-1);
  assertEquals(kick && `${kick.method} ${kick.url}`, `POST ${URL_BASE}/functions/v1/social-publish-worker`);
  assertEquals(kick?.headers["authorization"], "Bearer internal-secret");
  assertEquals(kick?.headers["content-type"], "application/json");
  assertEquals(JSON.parse(kick?.body ?? "null"), { source: "publish_now", social_post_id: POST_ID });
});

Deno.test("social-schedule-post: a worker kick that fails is logged and the answer is unchanged", async () => {
  const down: Route = { ...worker, respond: () => Promise.reject(new TypeError("connection refused")) };
  const { response, logs } = await fn.call(scheduleRequest(payload({ scheduled_at: new Date().toISOString() })), [...routes(), down]);
  assertEquals(await response.json(), { social_post_id: POST_ID, target_count: 2 });
  assertEquals(logs, [{ level: "error", args: ["[social-schedule-post] worker kick failed:", "connection refused"] }]);
});

Deno.test("social-schedule-post: a post insert that fails answers 500 with the database's message and writes nothing else", async () => {
  const { response, requests } = await fn.call(scheduleRequest(), [
    rest("POST", "social_posts", dbError(400, "23514", 'new row for relation "social_posts" violates check constraint')),
    ...routes(),
  ]);
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: 'new row for relation "social_posts" violates check constraint' });
  assertEquals(requests.length, READS.length + 1);
});

Deno.test("social-schedule-post: targets that can't be written delete the new post and answer 400", async () => {
  const { response, requests } = await fn.call(scheduleRequest(), [
    rest("POST", "social_post_targets", dbError(409, "23505", "duplicate key value violates unique constraint")),
    ...routes(),
  ]);
  assertEquals(response.status, 400);
  assertEquals(await response.json(), { error: "Could not create targets: duplicate key value violates unique constraint" });
  assertEquals(summary(requests).slice(-1), [`DELETE ${URL_BASE}/rest/v1/social_posts?id=eq.${POST_ID}`]);
  assertEquals(requests.at(-1)?.headers["authorization"], "Bearer service-role-key");
});

Deno.test("social-schedule-post: log and notification inserts that fail don't change the answer", async () => {
  const { response } = await fn.call(scheduleRequest(), [
    rest("POST", "activity_logs", dbError(403, "42501", "permission denied")),
    rest("POST", "notifications", dbError(403, "42501", "permission denied")),
    ...routes(),
  ]);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { social_post_id: POST_ID, target_count: 2 });
});

Deno.test("social-schedule-post: a destination that isn't an object throws inside the handler and answers 500 with the error's message", async () => {
  const { response, requests } = await fn.call(scheduleRequest(payload({ destinations: [null] })), routes());
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Cannot read properties of null (reading 'meta_account_id')" });
  assertEquals(requests.length, 2);
});
