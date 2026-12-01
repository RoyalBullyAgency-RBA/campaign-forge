// Pins what enqueue-campaign-generation does today: it needs a signed-in user
// who can read the campaign; it refuses a campaign whose People Profile was
// revoked; when a full generation for this version is already queued or
// running it kicks the worker for that job instead; otherwise it clears the
// version's old terminal jobs and queued or draft assets, marks the campaign
// queued, inserts one queued asset per asset type in the channel mix, inserts
// the job, logs it, records the activity and kicks automation-worker in the
// background. The auth server, the database and automation-worker are faked
// at fetch, behind the real Supabase client.

import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "3e1d2c4b-5a69-4788-9b0c-1d2e3f405162";
const CAMPAIGN_ID = "4f2e3d5c-6b7a-4899-a0c1-2e3f40516273";
const JOB_ID = "5a3f4e6d-7c8b-49aa-b1d2-3f4051627384";
const EXISTING_JOB_ID = "6b405f7e-8d9c-4abb-82e3-405162738495";

const fn = await loadFunction("enqueue-campaign-generation", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function enqueueRequest(body: unknown, authorization: string | null = "Bearer user-jwt") {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (authorization !== null) headers.set("Authorization", authorization);
  return new Request(`${URL_BASE}/functions/v1/enqueue-campaign-generation`, {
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
    status: "draft",
    channel_mix: ["metadata", "facebook", "ad_copy", "campaign_brief"],
    current_version_number: 3,
    people_profile_version_id: null,
    people_profile_access_status: null,
    ...overrides,
  };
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
  /** The queued or running job with this version's key, if any. */
  existingJob?: Row | null;
  /** The job insert's answer; the default returns the new job. */
  jobInsert?: () => Response;
  /** automation-worker's answer to the kick. */
  worker?: () => Response;
}

function routes(world: World = {}): Route[] {
  const campaign = world.campaign === undefined ? campaignRow() : world.campaign;
  return [
    signedIn,
    rest("GET", "campaigns", () => campaign ? Response.json(campaign) : noSingleRow()),
    rest("PATCH", "campaigns", noContent),
    rest("GET", "automation_jobs", () => Response.json(world.existingJob ? [world.existingJob] : [])),
    rest("DELETE", "automation_jobs", noContent),
    rest("POST", "automation_jobs", (request) =>
      world.jobInsert ? world.jobInsert() : request.json().then((rows: unknown) =>
        Response.json({ id: JOB_ID, ...(Array.isArray(rows) && isRecord(rows[0]) ? rows[0] : {}) }, { status: 201 })
      )),
    rest("DELETE", "campaign_assets", noContent),
    rest("POST", "campaign_assets", created),
    rest("POST", "generation_logs", created),
    rest("POST", "activity_logs", created),
    {
      method: "POST",
      url: `${URL_BASE}/functions/v1/automation-worker`,
      respond: world.worker ?? (() => Response.json({ processed: 0, results: [] })),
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

const KEY = `campaign_generate_full:${CAMPAIGN_ID}:v3`;
const READS = [
  `GET ${URL_BASE}/auth/v1/user`,
  `GET ${URL_BASE}/rest/v1/campaigns?select=*&id=eq.${CAMPAIGN_ID}`,
];
const EXISTING_JOB_READ = `GET ${URL_BASE}/rest/v1/automation_jobs?select=id,status&idempotency_key=eq.${KEY}&status=in.(queued,running)`;
const LOG_INSERT =
  `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","automation_job_id","event_type","message","level","metadata"`;

Deno.test("enqueue-campaign-generation: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(
    new Request(`${URL_BASE}/functions/v1/enqueue-campaign-generation`, { method: "OPTIONS" }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("enqueue-campaign-generation: without an Authorization header it answers 401 and calls nothing", async () => {
  const { response, requests } = await fn.call(enqueueRequest({ campaign_id: CAMPAIGN_ID }, null));
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(requests, []);
});

Deno.test("enqueue-campaign-generation: a token auth rejects gets 401 after only the auth check", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () =>
      Response.json(
        { code: 403, error_code: "bad_jwt", msg: "invalid JWT: unable to parse or verify signature, token is malformed" },
        { status: 403 },
      ),
  };
  const { response, requests } = await fn.call(enqueueRequest({ campaign_id: CAMPAIGN_ID }, "Bearer not-a-jwt"), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [`GET ${URL_BASE}/auth/v1/user`]);
  assertEquals(requests[0]?.headers["authorization"], "Bearer not-a-jwt");
  assertEquals(requests[0]?.headers["apikey"], "anon-key");
});

Deno.test("enqueue-campaign-generation: a body without campaign_id is 400 and one that isn't JSON is 500, after the auth check", async () => {
  const missing = await fn.call(enqueueRequest({}), routes());
  assertEquals(missing.response.status, 400);
  assertEquals(await missing.response.json(), { error: "campaign_id required" });
  assertEquals(summary(missing.requests), [`GET ${URL_BASE}/auth/v1/user`]);

  const broken = await fn.call(enqueueRequest("not json"), routes());
  assertEquals(broken.response.status, 500);
  const answer: unknown = await broken.response.json();
  assert(isRecord(answer) && typeof answer["error"] === "string" && answer["error"].length > 0, JSON.stringify(answer));
  assertEquals(summary(broken.requests), [`GET ${URL_BASE}/auth/v1/user`]);
});

Deno.test("enqueue-campaign-generation: a campaign the user can't read is 404, read with the user's token", async () => {
  const { response, requests } = await fn.call(enqueueRequest({ campaign_id: CAMPAIGN_ID }), routes({ campaign: null }));
  assertEquals(response.status, 404);
  assertEquals(await response.json(), { error: "Campaign not found" });
  assertEquals(summary(requests), READS);
  assertEquals(requests[1]?.headers["authorization"], "Bearer user-jwt");
  assertEquals(requests[1]?.headers["apikey"], "anon-key");
});

Deno.test("enqueue-campaign-generation: a campaign whose People Profile was revoked is 409 and nothing is written", async () => {
  const { response, requests } = await fn.call(
    enqueueRequest({ campaign_id: CAMPAIGN_ID }),
    routes({ campaign: campaignRow({ people_profile_access_status: "revoked" }) }),
  );
  assertEquals(response.status, 409);
  assertEquals(await response.json(), {
    error:
      "The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.",
  });
  assertEquals(summary(requests), READS);
});

Deno.test("enqueue-campaign-generation: a full generation already queued or running is kicked again and nothing else is written", async () => {
  const { response, requests } = await fn.call(
    enqueueRequest({ campaign_id: CAMPAIGN_ID }),
    routes({ existingJob: { id: EXISTING_JOB_ID, status: "running" } }),
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { message: "Generation already in progress", job_id: EXISTING_JOB_ID });
  assertEquals(summary(requests), [
    ...READS,
    EXISTING_JOB_READ,
    `POST ${URL_BASE}/functions/v1/automation-worker`,
    `POST ${URL_BASE}/rest/v1/generation_logs`,
  ]);
  assertEquals(requests[2]?.headers["authorization"], "Bearer service-role-key");
  assertEquals(requests[3]?.headers["authorization"], "Bearer service-role-key");
  assertEquals(bodyOf(requests[4]), {
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: EXISTING_JOB_ID,
    level: "info",
    event_type: "worker_kicked",
    message: "Queue worker invoked after enqueue/resume",
    metadata: {},
  });
});

Deno.test("enqueue-campaign-generation: a new generation clears the version, queues its assets and the job, logs it and kicks the worker", async () => {
  const { response, requests, logs } = await fn.call(enqueueRequest({ campaign_id: CAMPAIGN_ID }), routes());
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { message: "Generation enqueued", job_id: JOB_ID });
  assertEquals(summary(requests), [
    ...READS,
    EXISTING_JOB_READ,
    `DELETE ${URL_BASE}/rest/v1/automation_jobs?idempotency_key=eq.${KEY}&status=in.(succeeded,completed,failed,cancelled,dead_letter)`,
    `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`,
    `DELETE ${URL_BASE}/rest/v1/campaign_assets?campaign_id=eq.${CAMPAIGN_ID}&version_number=eq.3&status=in.(queued,draft)`,
    `POST ${URL_BASE}/rest/v1/campaign_assets?columns="campaign_id","asset_type","title","status","content","text_content","version_number"`,
    `POST ${URL_BASE}/rest/v1/automation_jobs?columns="user_id","campaign_id","job_type","idempotency_key","status","payload"&select=*`,
    LOG_INSERT,
    `POST ${URL_BASE}/rest/v1/activity_logs?columns="actor_user_id","entity_type","entity_id","action","campaign_id","metadata"`,
    `POST ${URL_BASE}/functions/v1/automation-worker`,
    `POST ${URL_BASE}/rest/v1/generation_logs`,
  ]);
  for (const request of requests.slice(2)) {
    if (request.url.includes("/functions/v1/")) continue;
    assertEquals(request.headers["authorization"], "Bearer service-role-key", request.url);
  }
  assertEquals(bodyOf(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`)[0]), { status: "queued" });
  // Asset types come from the channel mix in ASSET_TYPES order; a channel that isn't an asset type is dropped.
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/campaign_assets`)[0]), [
    ["campaign_brief", "Campaign Brief"],
    ["ad_copy", "Ad Copy"],
    ["metadata", "Campaign Metadata"],
  ].map(([asset_type, title]) => ({
    campaign_id: CAMPAIGN_ID,
    asset_type,
    title,
    status: "queued",
    content: {},
    text_content: null,
    version_number: 3,
  })));
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0]), [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    job_type: "campaign_generate_full",
    idempotency_key: KEY,
    status: "queued",
    payload: {
      campaign_id: CAMPAIGN_ID,
      version_number: 3,
      asset_types: ["campaign_brief", "ad_copy", "metadata"],
      channel_mix: ["metadata", "facebook", "ad_copy", "campaign_brief"],
    },
  }]);
  const [enqueued, kicked] = find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map(bodyOf);
  assertEquals(enqueued, [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    event_type: "generation_enqueued",
    message: "Full campaign generation enqueued (v3)",
    level: "info",
    metadata: {},
  }]);
  assertEquals(isRecord(kicked) ? [kicked["event_type"], kicked["automation_job_id"]] : kicked, ["worker_kicked", JOB_ID]);
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/activity_logs`)[0]), [{
    actor_user_id: USER_ID,
    entity_type: "campaign",
    entity_id: CAMPAIGN_ID,
    action: "generation_started",
    campaign_id: CAMPAIGN_ID,
    metadata: {},
  }]);
  assertEquals(logs, []);
});

Deno.test("enqueue-campaign-generation: a channel mix with no asset types, or none at all, queues no assets and a job with none", async () => {
  for (const channel_mix of [["facebook", "email"], null]) {
    const { response, requests } = await fn.call(
      enqueueRequest({ campaign_id: CAMPAIGN_ID }),
      routes({ campaign: campaignRow({ channel_mix }) }),
    );
    assertEquals(await response.json(), { message: "Generation enqueued", job_id: JOB_ID });
    assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/campaign_assets`)[0]), []);
    const job = bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/automation_jobs`)[0]);
    assertEquals(
      Array.isArray(job) && isRecord(job[0]) && isRecord(job[0]["payload"]) ? job[0]["payload"] : job,
      { campaign_id: CAMPAIGN_ID, version_number: 3, asset_types: [], channel_mix: channel_mix ?? [] },
    );
  }
});

Deno.test("enqueue-campaign-generation: a job insert the database refuses answers 500 Internal error, as PostgREST errors are not Error instances, after the assets were queued", async () => {
  const { response, requests, logs } = await fn.call(
    enqueueRequest({ campaign_id: CAMPAIGN_ID }),
    routes({
      jobInsert: () =>
        Response.json({
          code: "23505",
          details: `Key (idempotency_key)=(${KEY}) already exists.`,
          hint: null,
          message: 'duplicate key value violates unique constraint "automation_jobs_idempotency_key_key"',
        }, { status: 409 }),
    }),
  );
  assertEquals(response.status, 500);
  assertEquals(await response.json(), { error: "Internal error" });
  assertEquals(summary(requests).slice(-2), [
    `POST ${URL_BASE}/rest/v1/campaign_assets?columns="campaign_id","asset_type","title","status","content","text_content","version_number"`,
    `POST ${URL_BASE}/rest/v1/automation_jobs?columns="user_id","campaign_id","job_type","idempotency_key","status","payload"&select=*`,
  ]);
  assertEquals(logs.map((line) => line.level), ["error"]);
});

Deno.test("enqueue-campaign-generation: a kick the worker refuses still answers enqueued and logs the failed kick", async () => {
  const { response, requests, logs } = await fn.call(
    enqueueRequest({ campaign_id: CAMPAIGN_ID }),
    routes({ worker: () => Response.json({ error: "Unauthorized" }, { status: 401 }) }),
  );
  assertEquals(await response.json(), { message: "Generation enqueued", job_id: JOB_ID });
  const kicked = bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`)[1]);
  assertEquals(isRecord(kicked) ? [kicked["level"], kicked["event_type"], kicked["message"]] : kicked, [
    "error",
    "worker_kick_failed",
    "Worker kick failed: status 401",
  ]);
  assertEquals(logs, [{ level: "error", args: ['[kickWorker] worker returned 401: {"error":"Unauthorized"}'] }]);
});
