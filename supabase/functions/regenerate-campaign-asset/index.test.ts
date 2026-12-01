// Pins what regenerate-campaign-asset does today: it needs a signed-in user
// who can read the campaign and a campaign_id and asset_type; it refuses a
// campaign whose People Profile was revoked; it reads the asset's
// conversation history at the current version, bumps the campaign's version
// with an optimistic lock (409 when another request got there first),
// inserts a campaign_regenerate_asset job carrying the history and the
// user's instructions, moves the asset to the new version as queued, marks
// the campaign generating, logs it and kicks automation-worker in the
// background. The auth server, the database and automation-worker are faked
// at fetch, behind the real Supabase client.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "7c516a8f-9e0d-4bcc-93f4-5162738495a6";
const CAMPAIGN_ID = "8d627b90-af1e-4cdd-a405-62738495a6b7";
const ASSET_ID = "9e738ca1-b02f-4dee-b516-738495a6b7c8";
const JOB_ID = "af849db2-c140-4eff-8627-8495a6b7c8d9";

const fn = await loadFunction("regenerate-campaign-asset", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function regenerateRequest(body: unknown, authorization: string | null = "Bearer user-jwt") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/regenerate-campaign-asset`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function campaignRow(overrides: Row = {}): Row {
  return {
    id: CAMPAIGN_ID,
    user_id: USER_ID,
    name: "Spring launch",
    status: "completed",
    channel_mix: ["ad_copy"],
    current_version_number: 2,
    people_profile_version_id: null,
    people_profile_access_status: null,
    ...overrides,
  };
}

const HISTORY = [
  { role: "system", content: "You are a marketer." },
  { role: "user", content: "Write ad copy." },
  { role: "assistant", content: '{"variations":[]}' },
];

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

const noContent = () => new Response(null, { status: 204 });
const created = () => new Response(null, { status: 201 });
/** PostgREST's answer when `.single()` finds no row. */
const noSingleRow = () =>
  Response.json({
    code: "PGRST116",
    details: "The result contains 0 rows",
    hint: null,
    message: "JSON object requested, multiple (or no) rows returned",
  }, { status: 406 });

function rest(method: string, table: string, respond: Route["respond"]): Route {
  return { method, url: `${URL_BASE}/rest/v1/${table}`, respond };
}

interface World {
  /** The campaign the user's client reads, or null when the user can't read it. */
  campaign?: Row | null;
  /** The asset at the current version, or null when there is none. */
  asset?: Row | null;
  /** Whether the optimistic version bump matches the campaign's row. */
  versionBumped?: boolean;
  /** The job insert's answer; the default returns the new job. */
  jobInsert?: () => Response;
}

function routes(world: World = {}): Route[] {
  const campaign = world.campaign === undefined ? campaignRow() : world.campaign;
  const asset = world.asset === undefined ? { id: ASSET_ID, content: { conversation_history: HISTORY } } : world.asset;
  return [
    signedIn,
    rest("GET", "campaigns", () => campaign ? Response.json(campaign) : noSingleRow()),
    rest("PATCH", "campaigns", (request) => {
      if (!new URL(request.url).searchParams.has("current_version_number")) return noContent();
      return world.versionBumped === false ? noSingleRow() : Response.json({ current_version_number: 3 });
    }),
    rest("GET", "campaign_assets", () => asset ? Response.json(asset) : noSingleRow()),
    rest("PATCH", "campaign_assets", noContent),
    rest("POST", "automation_jobs", (request) =>
      world.jobInsert ? world.jobInsert() : request.json().then((rows: unknown) =>
        Response.json({ id: JOB_ID, ...(Array.isArray(rows) && isRecord(rows[0]) ? rows[0] : {}) }, { status: 201 })
      )),
    rest("POST", "generation_logs", created),
    {
      method: "POST",
      url: `${URL_BASE}/functions/v1/automation-worker`,
      respond: () => Response.json({ processed: 0, results: [] }),
    },
  ];
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function find(requests: RecordedRequest[], method: string, prefix: string) {
  return requests.filter((r) => r.method === method && r.url.startsWith(prefix));
}

function jobPayload(requests: RecordedRequest[]): unknown {
  const rows = bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0]);
  return Array.isArray(rows) && isRecord(rows[0]) ? rows[0]["payload"] : rows;
}

const BODY = { campaign_id: CAMPAIGN_ID, asset_type: "ad_copy", user_instructions: "Make it punchier" };
const READS = [
  `GET ${URL_BASE}/auth/v1/user`,
  `GET ${URL_BASE}/rest/v1/campaigns?select=*&id=eq.${CAMPAIGN_ID}`,
];
const ASSET_READ =
  `GET ${URL_BASE}/rest/v1/campaign_assets?select=id,content&campaign_id=eq.${CAMPAIGN_ID}&asset_type=eq.ad_copy&version_number=eq.2`;
const VERSION_BUMP =
  `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}&current_version_number=eq.2&select=current_version_number`;

Deno.test("regenerate-campaign-asset: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(
    new Request(`${URL_BASE}/functions/v1/regenerate-campaign-asset`, { method: "OPTIONS" }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("regenerate-campaign-asset: without an Authorization header it answers 401 and calls nothing", async () => {
  const { response, requests } = await fn.call(regenerateRequest(BODY, null));
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(requests, []);
});

Deno.test("regenerate-campaign-asset: a token auth rejects gets 401 after only the auth check", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () =>
      Response.json(
        { code: 403, error_code: "bad_jwt", msg: "invalid JWT: unable to parse or verify signature, token is malformed" },
        { status: 403 },
      ),
  };
  const { response, requests } = await fn.call(regenerateRequest(BODY, "Bearer not-a-jwt"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`]);
});

Deno.test("regenerate-campaign-asset: a body without campaign_id or asset_type is 400 and one that isn't JSON is 500, after the auth check", async () => {
  for (const body of [{ asset_type: "ad_copy" }, { campaign_id: CAMPAIGN_ID }, { campaign_id: CAMPAIGN_ID, asset_type: "" }]) {
    const { response, requests } = await fn.call(regenerateRequest(body), routes());
    assertEquals(response.status, 400, JSON.stringify(body));
    assertEquals(await response.json(), { error: "campaign_id and asset_type required" });
    assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`]);
  }
  const broken = await fn.call(regenerateRequest("not json"), routes());
  assertEquals(broken.response.status, 500);
  const answer: unknown = await broken.response.json();
  assert(isRecord(answer) && typeof answer["error"] === "string" && answer["error"].length > 0, JSON.stringify(answer));
  assertEquals(summary(broken.requests), [`GET ${URL_BASE}/auth/v1/user`]);
});

Deno.test("regenerate-campaign-asset: a campaign the user can't read is 404, read with the user's token", async () => {
  const { response, requests } = await fn.call(regenerateRequest(BODY), routes({ campaign: null }));
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: "Campaign not found" });
  assertEquals(summary(requests), READS);
  assertEquals(requests[1]?.headers["authorization"], "Bearer user-jwt");
});

Deno.test("regenerate-campaign-asset: a campaign whose People Profile was revoked is 409 and nothing is written", async () => {
  const { response, requests } = await fn.call(
    regenerateRequest(BODY),
    routes({ campaign: campaignRow({ people_profile_access_status: "revoked" }) }),
  );
  assertEquals(response.status, 409);
  assertEquals(await response.json(), {
    error:
      "The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.",
  });
  assertEquals(summary(requests), READS);
});

Deno.test("regenerate-campaign-asset: when another request already bumped the version it is 409 and no job is made", async () => {
  const { response, requests } = await fn.call(regenerateRequest(BODY), routes({ versionBumped: false }));
  assertEquals(response.status, 409);
  assertEquals(await response.json(), { error: "Campaign was modified concurrently — please try again" });
  assertEquals(summary(requests), [...READS, ASSET_READ, VERSION_BUMP]);
  assertEquals(bodyOf(requests[3]), { current_version_number: 3 });
});

Deno.test("regenerate-campaign-asset: a regeneration bumps the version, queues a job with the history and instructions, moves the asset and kicks the worker", async () => {
  const { response, requests, logs } = await fn.call(regenerateRequest(BODY), routes());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { message: "Regeneration enqueued", job_id: JOB_ID });
  assertEquals(summary(requests), [
    ...READS,
    ASSET_READ,
    VERSION_BUMP,
    `POST ${URL_BASE}/rest/v1/automation_jobs?columns="user_id","campaign_id","job_type","idempotency_key","status","payload"&select=*`,
    `PATCH ${URL_BASE}/rest/v1/campaign_assets?campaign_id=eq.${CAMPAIGN_ID}&asset_type=eq.ad_copy&version_number=eq.2`,
    `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`,
    `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","automation_job_id","event_type","message","level","metadata"`,
    `POST ${URL_BASE}/functions/v1/automation-worker`,
    `POST ${URL_BASE}/rest/v1/generation_logs`,
  ]);
  for (const request of requests.slice(2)) {
    assertEquals(request.headers["authorization"], "Bearer service-role-key", request.url);
  }
  const rows = bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0]);
  const job = Array.isArray(rows) && isRecord(rows[0]) ? rows[0] : {};
  assertMatch(String(job["idempotency_key"]), new RegExp(`^campaign_regenerate_asset:${CAMPAIGN_ID}:ad_copy:v3:\\d+$`));
  assertEquals({ ...job, idempotency_key: "" }, {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    job_type: "campaign_regenerate_asset",
    idempotency_key: "",
    status: "queued",
    payload: {
      campaign_id: CAMPAIGN_ID,
      asset_id: ASSET_ID,
      asset_type: "ad_copy",
      version_number: 3,
      asset_types: ["ad_copy"],
      conversation_history: HISTORY,
      user_instructions: "Make it punchier",
    },
  });
  assertEquals(bodyOf(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaign_assets`)[0]), {
    status: "queued",
    text_content: null,
    content: {},
    version_number: 3,
  });
  assertEquals(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`).map(bodyOf), [
    { current_version_number: 3 },
    { status: "generating" },
  ]);
  const [enqueued, kicked] = find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map(bodyOf);
  assertEquals(enqueued, [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    event_type: "regenerate_enqueued",
    message: "Regeneration of ad_copy enqueued",
    level: "info",
    metadata: {},
  }]);
  assertEquals(isRecord(kicked) ? [kicked["event_type"], kicked["automation_job_id"]] : kicked, ["worker_kicked", JOB_ID]);
  assertEquals(logs, []);
});

Deno.test("regenerate-campaign-asset: without an asset at the version, a history or instructions, the job carries nulls", async () => {
  const cases: [World, Row, unknown][] = [
    [{ asset: null }, { campaign_id: CAMPAIGN_ID, asset_type: "ad_copy" }, { asset_id: null, history: null, instructions: null }],
    [{ asset: { id: ASSET_ID, content: {} } }, { ...BODY, user_instructions: "" }, {
      asset_id: ASSET_ID,
      history: null,
      instructions: null,
    }],
    [{ asset: { id: ASSET_ID, content: null } }, BODY, { asset_id: ASSET_ID, history: null, instructions: "Make it punchier" }],
  ];
  for (const [world, body, expected] of cases) {
    const { response, requests } = await fn.call(regenerateRequest(body), routes(world));
    assertEquals(await response.json(), { message: "Regeneration enqueued", job_id: JOB_ID });
    const payload = jobPayload(requests);
    assertEquals(
      isRecord(payload)
        ? { asset_id: payload["asset_id"], history: payload["conversation_history"], instructions: payload["user_instructions"] }
        : payload,
      expected,
    );
  }
});

Deno.test("regenerate-campaign-asset: a job insert the database refuses answers 500 with the error stringified to [object Object], after the version was bumped, and the asset is not moved", async () => {
  const { response, requests, logs } = await fn.call(
    regenerateRequest(BODY),
    routes({
      jobInsert: () =>
        Response.json({
          code: "23503",
          details: `Key (campaign_id)=(${CAMPAIGN_ID}) is not present in table "campaigns".`,
          hint: null,
          message: 'insert or update on table "automation_jobs" violates foreign key constraint "automation_jobs_campaign_id_fkey"',
        }, { status: 409 }),
    }),
  );
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "[object Object]" });
  assertEquals(summary(requests), [
    ...READS,
    ASSET_READ,
    VERSION_BUMP,
    `POST ${URL_BASE}/rest/v1/automation_jobs?columns="user_id","campaign_id","job_type","idempotency_key","status","payload"&select=*`,
  ]);
  assertEquals(logs.map((line) => line.level), ["error"]);
});
