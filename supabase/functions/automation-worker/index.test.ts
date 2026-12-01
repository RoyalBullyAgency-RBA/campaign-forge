// Pins what automation-worker does today: only the service-role key or the
// internal secret may run it; each run picks up to two jobs through
// pick_next_job under one worker id; a campaign job without a campaign, for
// a deleted campaign, or (except image jobs) for a failed campaign is marked
// succeeded as skipped; every other job is sent to the function its type
// names, with the job or its payload as the body and the service-role key; a
// 202 re-queues the job, another failure retries it with backoff until its
// last attempt makes it dead_letter and fails the campaign, and a success
// marks it succeeded and reconciles the campaign; when work remains it kicks
// itself again. The database and the target functions are faked at fetch,
// behind the real Supabase client.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
};
const USER_ID = "b095aec3-d251-4f00-9738-95a6b7c8d9ea";
const CAMPAIGN_ID = "c1a6bfd4-e362-4011-a849-a6b7c8d9eafb";
const JOB_ID = "d2b7c0e5-f473-4122-b95a-b7c8d9eafb0c";
const SECOND_JOB_ID = "e3c8d1f6-0584-4233-8a6b-c8d9eafb0c1d";

const fn = await loadFunction("automation-worker", ENV);

type Row = Record<string, unknown>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function workerRequest(authorization = "Bearer internal-secret") {
  return new Request(`${URL_BASE}/functions/v1/automation-worker`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify({ kicked_at: "2026-11-28T10:00:00.000Z" }),
  });
}

/** A row as pick_next_job returns it: the job, now running and locked by the caller. */
function jobRow(overrides: Row = {}): Row {
  return {
    id: JOB_ID,
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    job_type: "campaign_generate_full",
    idempotency_key: `campaign_generate_full:${CAMPAIGN_ID}:v1`,
    status: "running",
    attempts: 0,
    max_attempts: 3,
    payload: { campaign_id: CAMPAIGN_ID, version_number: 1 },
    run_after: "2026-11-28T09:59:00.000Z",
    locked_at: "2026-11-28T10:00:00.000Z",
    locked_by: "worker",
    last_error: null,
    created_at: "2026-11-28T09:59:00.000Z",
    updated_at: "2026-11-28T10:00:00.000Z",
    ...overrides,
  };
}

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

/** Each target function's success answer, as its code sends it. */
const TARGETS: Record<string, () => Response> = {
  "generate-campaign-asset": () => Response.json({ success: true, assets_generated: 12 }),
  "generate-campaign-images": () => Response.json({ success: true, images_generated: 3 }),
  "build-campaign-zip": () =>
    Response.json({ success: true, zip_path: `${USER_ID}/${CAMPAIGN_ID}/v1/campaign.zip`, file_count: 14, size_bytes: 20480 }),
  "generate-custom-asset-images": () => Response.json({ ok: true, status: "ready", success: 2, failure: 0 }),
  "generate-ai-chat-images": () => Response.json({ ok: true, processed: 2, success: 2, failure: 0 }),
  "generate-standalone-asset-images": () => Response.json({ ok: true, processed: 2, success: 2, failure: 0 }),
};

interface World {
  /** What each pick_next_job call answers, in order; after the last, nothing is due. */
  picks?: unknown[];
  /** The job's campaign status, or null when the campaign is gone. */
  campaignStatus?: string | null;
  /** Every target function's answer, in place of its own success answer. */
  target?: () => Response;
  /** How many jobs are queued and due, for the closing count. */
  queuedCount?: number;
}

function routes(world: World = {}): Route[] {
  const picks = world.picks ?? [];
  let picked = 0;
  const campaignStatus = world.campaignStatus === undefined ? "generating" : world.campaignStatus;
  return [
    rest("POST", "rpc/pick_next_job", () => {
      picked += 1;
      return Response.json(picks[picked - 1] ?? []);
    }),
    rest("GET", "campaigns", () => campaignStatus === null ? noSingleRow() : Response.json({ status: campaignStatus })),
    rest("PATCH", "campaigns", noContent),
    rest("PATCH", "automation_jobs", noContent),
    rest("GET", "automation_jobs", () => Response.json([])),
    rest("HEAD", "automation_jobs", () =>
      new Response(null, { status: 200, headers: { "Content-Range": `*/${String(world.queuedCount ?? 0)}` } })),
    rest("GET", "campaign_asset_images", () => Response.json([])),
    rest("POST", "generation_logs", created),
    ...Object.entries(TARGETS).map(([name, succeed]): Route => ({
      method: "POST",
      url: `${URL_BASE}/functions/v1/${name}`,
      respond: world.target ?? succeed,
    })),
    {
      method: "POST",
      url: `${URL_BASE}/functions/v1/automation-worker`,
      respond: () => Response.json({ processed: 0, results: [] }),
    },
  ];
}

/** reconcileCampaignStatus' requests: the campaign's active jobs and images, then its new status. */
const RECONCILE = [
  `GET ${URL_BASE}/rest/v1/automation_jobs?select=job_type,status,locked_at&campaign_id=eq.${CAMPAIGN_ID}&status=in.(queued,running)`,
  `GET ${URL_BASE}/rest/v1/campaign_asset_images?select=id&campaign_id=eq.${CAMPAIGN_ID}&status=in.(queued,generating)`,
  `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`,
];

/**
 * Each request as method and decoded URL, the closing count's timestamp as
 * <now>. reconcileCampaignStatus reads the active jobs and images in
 * parallel, so those two reads are put in a fixed order.
 */
function summary(requests: RecordedRequest[]) {
  const lines = requests.map((r) =>
    `${r.method} ${decodeURIComponent(r.url)}`.replace(/run_after=lte\.[^&]+/, "run_after=lte.<now>")
  );
  const [jobs, images] = RECONCILE;
  for (let i = 0; i + 1 < lines.length; i++) {
    if (lines[i] === images && lines[i + 1] === jobs) lines.splice(i, 2, jobs, images);
  }
  return lines;
}

function bodyOf(request: RecordedRequest | undefined): unknown {
  return request?.body ? JSON.parse(request.body) : undefined;
}

function find(requests: RecordedRequest[], method: string, prefix: string) {
  return requests.filter((r) => r.method === method && r.url.startsWith(prefix));
}

function jobUpdates(requests: RecordedRequest[]): unknown[] {
  return find(requests, "PATCH", `${URL_BASE}/rest/v1/automation_jobs`).map(bodyOf);
}

function logEvents(requests: RecordedRequest[]): unknown[] {
  return find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map((r) => {
    const body = bodyOf(r);
    const row: unknown = Array.isArray(body) ? body[0] : body;
    return isRecord(row) ? [row["event_type"], row["level"], row["message"]] : body;
  });
}

const PICK = `POST ${URL_BASE}/rest/v1/rpc/pick_next_job`;
const COUNT = `HEAD ${URL_BASE}/rest/v1/automation_jobs?select=id&status=eq.queued&run_after=lte.<now>`;
const CAMPAIGN_READ = `GET ${URL_BASE}/rest/v1/campaigns?select=status&id=eq.${CAMPAIGN_ID}`;
const JOB_UPDATE = `PATCH ${URL_BASE}/rest/v1/automation_jobs?id=eq.${JOB_ID}`;
const LOG_INSERT =
  `POST ${URL_BASE}/rest/v1/generation_logs?columns="user_id","campaign_id","automation_job_id","event_type","message","level","metadata"`;
const KICK = [`POST ${URL_BASE}/functions/v1/automation-worker`, `POST ${URL_BASE}/rest/v1/generation_logs`];

interface RunSummary {
  processed: number;
  results: unknown[];
}

async function answerOf(response: Response): Promise<RunSummary> {
  const answer: unknown = await response.json();
  if (!isRecord(answer) || typeof answer["processed"] !== "number" || !Array.isArray(answer["results"])) {
    throw new Error(`not a run summary: ${JSON.stringify(answer)}`);
  }
  return { processed: answer["processed"], results: answer["results"] };
}

Deno.test("automation-worker: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/automation-worker`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(await response.text(), "");
  assertEquals(response.headers.get("Access-Control-Allow-Origin"), "*");
  assertEquals(requests, []);
});

Deno.test("automation-worker: callers without the service-role key or internal secret get 401 and nothing runs; both keys get in", async () => {
  const cases: [string, string][] = [
    ["", "Missing Authorization"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer some-user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await fn.call(workerRequest(authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
  for (const authorization of ["Bearer service-role-key", "Bearer internal-secret"]) {
    const { response } = await fn.call(workerRequest(authorization), routes());
    assertEquals(response.status, 200, authorization);
  }
});

Deno.test("automation-worker: with nothing due it picks once, counts the queue and answers an empty run without kicking", async () => {
  const first = await fn.call(workerRequest(), routes());
  assertEquals(first.response.status, 200);
  assertEquals(await answerOf(first.response), { processed: 0, results: [] });
  assertEquals(summary(first.requests), [PICK, COUNT]);
  for (const request of first.requests) assertEquals(request.headers["authorization"], "Bearer service-role-key");
  assertEquals(first.requests[1]?.headers["prefer"], "count=exact");

  // The worker id is made once when the function loads and sent with every pick.
  const second = await fn.call(workerRequest(), routes());
  const [a, b] = [bodyOf(first.requests[0]), bodyOf(second.requests[0])];
  assert(isRecord(a) && typeof a["worker_id"] === "string", JSON.stringify(a));
  assertMatch(a["worker_id"], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assertEquals(b, a);
});

Deno.test("automation-worker: with jobs still queued and due, an empty run kicks itself again", async () => {
  const { response, requests } = await fn.call(workerRequest(), routes({ queuedCount: 4 }));
  assertEquals(await answerOf(response), { processed: 0, results: [] });
  assertEquals(summary(requests), [PICK, COUNT, ...KICK]);
  assertEquals(bodyOf(requests[3]), {
    user_id: null,
    campaign_id: null,
    automation_job_id: null,
    level: "info",
    event_type: "worker_kicked",
    message: "Queue worker invoked after enqueue/resume",
    metadata: {},
  });
});

Deno.test("automation-worker: a succeeded campaign job is sent with the job, marked succeeded, its campaign reconciled and logged", async () => {
  const job = jobRow({ attempts: 1 });
  const { response, requests, logs } = await fn.call(workerRequest(), routes({ picks: [[job]] }));
  assertEquals(response.status, 200);
  assertEquals(await answerOf(response), { processed: 1, results: [{ jobId: JOB_ID, status: "succeeded" }] });
  assertEquals(summary(requests), [
    PICK,
    CAMPAIGN_READ,
    LOG_INSERT,
    `POST ${URL_BASE}/functions/v1/generate-campaign-asset`,
    JOB_UPDATE,
    ...RECONCILE,
    LOG_INSERT,
    PICK,
    COUNT,
  ]);
  const [call] = find(requests, "POST", `${URL_BASE}/functions/v1/generate-campaign-asset`);
  assertEquals(call?.headers["authorization"], "Bearer service-role-key");
  assertEquals(call?.headers["content-type"], "application/json");
  assertEquals(bodyOf(call), { job_id: JOB_ID, job });
  assertEquals(jobUpdates(requests), [{ status: "succeeded", locked_at: null, locked_by: null, attempts: 2, last_error: null }]);
  assertEquals(bodyOf(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`)[0]), { status: "completed" });
  assertEquals(logEvents(requests), [
    ["job_started", "info", "Processing campaign_generate_full (attempt 2)"],
    ["job_succeeded", "info", "campaign_generate_full completed"],
  ]);
  const [started] = find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`).map(bodyOf);
  assertEquals(started, [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    event_type: "job_started",
    message: "Processing campaign_generate_full (attempt 2)",
    level: "info",
    metadata: {},
  }]);
  assertEquals(logs, []);
});

Deno.test("automation-worker: pick_next_job answering a single row instead of a list is processed the same", async () => {
  const { response } = await fn.call(workerRequest(), routes({ picks: [jobRow()] }));
  assertEquals(await answerOf(response), { processed: 1, results: [{ jobId: JOB_ID, status: "succeeded" }] });
});

Deno.test("automation-worker: each job type goes to its function with the service-role key, the image jobs of other features with their payload and the job id", async () => {
  const campaignPayload = { campaign_id: CAMPAIGN_ID, version_number: 1 };
  // The payloads custom-chat, ai-chat and regenerate-standalone-asset queue these jobs with.
  const customAsset = { custom_asset_id: "f4d9e2a7-1695-4344-9b7c-d9eafb0c1d2e" };
  const chatMessage = { message_id: "a5eaf3b8-27a6-4455-8c8d-eafb0c1d2e3f" };
  const standaloneAsset = { standalone_asset_id: "b6fb04c9-38b7-4566-9d9e-fb0c1d2e3f40" };
  const cases: [string, string, Row, (job: Row) => unknown][] = [
    ["campaign_generate_full", "generate-campaign-asset", campaignPayload, (job) => ({ job_id: JOB_ID, job })],
    ["campaign_generate_asset", "generate-campaign-asset", campaignPayload, (job) => ({ job_id: JOB_ID, job })],
    ["campaign_regenerate_asset", "generate-campaign-asset", campaignPayload, (job) => ({ job_id: JOB_ID, job })],
    ["campaign_generate_images", "generate-campaign-images", campaignPayload, (job) => ({ job_id: JOB_ID, job })],
    ["campaign_regenerate_image", "generate-campaign-images", campaignPayload, (job) => ({ job_id: JOB_ID, job })],
    ["campaign_build_zip", "build-campaign-zip", campaignPayload, (job) => ({ job_id: JOB_ID, job })],
    ["custom_asset_image", "generate-custom-asset-images", customAsset, () => ({ ...customAsset, job_id: JOB_ID })],
    ["ai_chat_image", "generate-ai-chat-images", chatMessage, () => ({ ...chatMessage, job_id: JOB_ID })],
    [
      "standalone_asset_image",
      "generate-standalone-asset-images",
      standaloneAsset,
      () => ({ ...standaloneAsset, job_id: JOB_ID }),
    ],
  ];
  for (const [jobType, target, payload, expectedBody] of cases) {
    // custom-chat queues its image job under the chat's campaign; ai-chat and standalone jobs have none.
    const hasCampaign = jobType.startsWith("campaign_") || jobType === "custom_asset_image";
    const job = jobRow({ job_type: jobType, payload, campaign_id: hasCampaign ? CAMPAIGN_ID : null });
    const { response, requests } = await fn.call(workerRequest(), routes({ picks: [[job]] }));
    assertEquals(await answerOf(response), { processed: 1, results: [{ jobId: JOB_ID, status: "succeeded" }] }, jobType);
    const calls = find(requests, "POST", `${URL_BASE}/functions/v1/`);
    assertEquals(calls.map((r) => r.url), [`${URL_BASE}/functions/v1/${target}`], jobType);
    assertEquals(calls[0]?.headers["authorization"], "Bearer service-role-key", jobType);
    assertEquals(bodyOf(calls[0]), expectedBody(job), jobType);
    // Only a campaign job reads its campaign first, and only a job with a campaign reconciles it.
    assertEquals(summary(requests).includes(CAMPAIGN_READ), jobType.startsWith("campaign_"), jobType);
    assertEquals(summary(requests).includes(RECONCILE[0] ?? ""), hasCampaign, jobType);
  }
});

Deno.test("automation-worker: a job of another feature without a payload is sent just its job id, and retries on the target's rejection", async () => {
  const job = jobRow({ job_type: "ai_chat_image", campaign_id: null, payload: null, attempts: 0, max_attempts: 3 });
  const { response, requests } = await fn.call(
    workerRequest(),
    // generate-ai-chat-images' answer to a body without a message_id.
    routes({ picks: [[job]], target: () => Response.json({ error: "message_id is required" }, { status: 400 }) }),
  );
  assertEquals(bodyOf(find(requests, "POST", `${URL_BASE}/functions/v1/generate-ai-chat-images`)[0]), { job_id: JOB_ID });
  assertEquals(await answerOf(response), {
    processed: 1,
    results: [{ jobId: JOB_ID, status: "retry", error: "message_id is required" }],
  });
});

Deno.test("automation-worker: a campaign job without a campaign id, or whose campaign is gone, is skipped as succeeded without a call", async () => {
  const cases: [World, string][] = [
    [{ picks: [[jobRow({ campaign_id: null })]] }, "Skipped: orphaned job with no campaign_id"],
    [{ picks: [[jobRow()]], campaignStatus: null }, "Skipped: campaign deleted"],
  ];
  for (const [world, lastError] of cases) {
    const { response, requests } = await fn.call(workerRequest(), routes(world));
    assertEquals(await answerOf(response), { processed: 1, results: [{ jobId: JOB_ID, status: "skipped" }] });
    assertEquals(
      summary(requests).filter((line) => line !== CAMPAIGN_READ),
      [PICK, JOB_UPDATE, PICK, COUNT],
      lastError,
    );
    assertEquals(jobUpdates(requests), [{ status: "succeeded", locked_at: null, locked_by: null, attempts: 1, last_error: lastError }]);
  }
});

Deno.test("automation-worker: a campaign job for a failed campaign is skipped and logged, but its image jobs still run", async () => {
  const skipped = await fn.call(workerRequest(), routes({ picks: [[jobRow()]], campaignStatus: "failed" }));
  assertEquals(await answerOf(skipped.response), { processed: 1, results: [{ jobId: JOB_ID, status: "skipped" }] });
  assertEquals(summary(skipped.requests), [PICK, CAMPAIGN_READ, JOB_UPDATE, LOG_INSERT, PICK, COUNT]);
  assertEquals(jobUpdates(skipped.requests), [{
    status: "succeeded",
    locked_at: null,
    locked_by: null,
    attempts: 1,
    last_error: "Skipped: campaign already failed",
  }]);
  assertEquals(logEvents(skipped.requests), [
    ["job_skipped", "info", "Skipped campaign_generate_full: campaign already failed"],
  ]);

  for (const jobType of ["campaign_generate_images", "campaign_regenerate_image"]) {
    const ran = await fn.call(workerRequest(), routes({ picks: [[jobRow({ job_type: jobType })]], campaignStatus: "failed" }));
    assertEquals(await answerOf(ran.response), { processed: 1, results: [{ jobId: JOB_ID, status: "succeeded" }] }, jobType);
  }
});

Deno.test("automation-worker: a 202 from the function re-queues the job to run now and kicks the worker without counting", async () => {
  const before = Date.now();
  const { response, requests } = await fn.call(
    workerRequest(),
    routes({ picks: [[jobRow()]], target: () =>
        Response.json({ success: true, partial: true, completed: "blog_post", remaining: 11 }, { status: 202 }) }),
  );
  const after = Date.now();
  assertEquals(await answerOf(response), { processed: 1, results: [{ jobId: JOB_ID, status: "partial_requeued" }] });
  assertEquals(summary(requests), [
    PICK,
    CAMPAIGN_READ,
    LOG_INSERT,
    `POST ${URL_BASE}/functions/v1/generate-campaign-asset`,
    JOB_UPDATE,
    LOG_INSERT,
    PICK,
    ...KICK,
  ]);
  const [update] = jobUpdates(requests);
  assert(isRecord(update) && typeof update["run_after"] === "string", JSON.stringify(update));
  const runAfter = Date.parse(update["run_after"]);
  assert(runAfter >= before && runAfter <= after, update["run_after"]);
  assertEquals({ ...update, run_after: "" }, {
    status: "queued",
    locked_at: null,
    locked_by: null,
    attempts: 1,
    last_error: null,
    run_after: "",
  });
  assertEquals(logEvents(requests)[1], [
    "job_partial",
    "info",
    "campaign_generate_full partial completion, re-queued for remaining work",
  ]);
});

Deno.test("automation-worker: a failing function retries the job with backoff, reconciles the campaign and kicks the worker", async () => {
  const before = Date.now();
  const { response, requests, logs } = await fn.call(
    workerRequest(),
    routes({
      picks: [[jobRow({ attempts: 0, max_attempts: 3 })]],
      target: () => Response.json({ error: "campaign_id required" }, { status: 400 }),
    }),
  );
  const after = Date.now();
  assertEquals(await answerOf(response), {
    processed: 1,
    results: [{ jobId: JOB_ID, status: "retry", error: "campaign_id required" }],
  });
  assertEquals(summary(requests), [
    PICK,
    CAMPAIGN_READ,
    LOG_INSERT,
    `POST ${URL_BASE}/functions/v1/generate-campaign-asset`,
    JOB_UPDATE,
    ...RECONCILE,
    LOG_INSERT,
    PICK,
    ...KICK,
  ]);
  const [update] = jobUpdates(requests);
  assert(isRecord(update) && typeof update["run_after"] === "string", JSON.stringify(update));
  // nextRunAfter(1): 60 s, plus up to 30% jitter.
  const delay = Date.parse(update["run_after"]);
  assert(delay >= before + 60_000 && delay <= after + 78_000, update["run_after"]);
  assertEquals({ ...update, run_after: "" }, {
    status: "queued",
    locked_at: null,
    locked_by: null,
    attempts: 1,
    last_error: "campaign_id required",
    run_after: "",
  });
  const failed = bodyOf(find(requests, "POST", `${URL_BASE}/rest/v1/generation_logs`)[1]);
  assertEquals(failed, [{
    user_id: USER_ID,
    campaign_id: CAMPAIGN_ID,
    automation_job_id: JOB_ID,
    event_type: "job_failed_retry",
    message: "campaign_generate_full failed: campaign_id required",
    level: "error",
    metadata: { attempt: 1, max: 3 },
  }]);
  assertEquals(logs, []);
});

Deno.test("automation-worker: a function's error text is sanitized before it is stored", async () => {
  const cases: [() => Response, string][] = [
    [() => new Response("<html><body>Bad Gateway</body></html>", { status: 502 }), "AI service temporarily unavailable. Please try again in a few minutes."],
    [() => Response.json({ error: "slow down" }, { status: 429 }), "Rate limit exceeded. Please try again in a moment."],
    [() => Response.json({ error: "Payment required" }, { status: 402 }), "AI credits exhausted. Please add funds in Settings > Workspace > Usage."],
    [() => new Response("", { status: 400 }), "generate-campaign-asset failed. Please try again."],
    [() => Response.json({ error: JSON.stringify({ error: "nested reason" }) }, { status: 409 }), "nested reason"],
  ];
  for (const [target, expected] of cases) {
    const { response } = await fn.call(workerRequest(), routes({ picks: [[jobRow()]], target }));
    assertEquals(await answerOf(response), { processed: 1, results: [{ jobId: JOB_ID, status: "retry", error: expected }] });
  }
});

Deno.test("automation-worker: a job's last attempt makes it dead_letter, fails the campaign and does not reconcile it", async () => {
  const before = Date.now();
  const { response, requests } = await fn.call(
    workerRequest(),
    routes({
      picks: [[jobRow({ attempts: 2, max_attempts: 3 })]],
      target: () => Response.json({ error: "Campaign not found" }, { status: 400 }),
    }),
  );
  const after = Date.now();
  assertEquals(await answerOf(response), {
    processed: 1,
    results: [{ jobId: JOB_ID, status: "dead_letter", error: "Campaign not found" }],
  });
  assertEquals(summary(requests), [
    PICK,
    CAMPAIGN_READ,
    LOG_INSERT,
    `POST ${URL_BASE}/functions/v1/generate-campaign-asset`,
    JOB_UPDATE,
    LOG_INSERT,
    `PATCH ${URL_BASE}/rest/v1/campaigns?id=eq.${CAMPAIGN_ID}`,
    PICK,
    COUNT,
  ]);
  const [update] = jobUpdates(requests);
  assert(isRecord(update) && typeof update["run_after"] === "string", JSON.stringify(update));
  const runAfter = Date.parse(update["run_after"]);
  assert(runAfter >= before && runAfter <= after, update["run_after"]);
  assertEquals({ ...update, run_after: "" }, {
    status: "dead_letter",
    locked_at: null,
    locked_by: null,
    attempts: 3,
    last_error: "Campaign not found",
    run_after: "",
  });
  assertEquals(bodyOf(find(requests, "PATCH", `${URL_BASE}/rest/v1/campaigns`)[0]), { status: "failed" });
  assertEquals(logEvents(requests)[1], ["job_dead_letter", "error", "campaign_generate_full failed: Campaign not found"]);
});

Deno.test("automation-worker: an unknown job type is retried with its error and no function is called", async () => {
  const job = jobRow({ job_type: "people_profile_sync", campaign_id: null });
  const { response, requests } = await fn.call(workerRequest(), routes({ picks: [[job]] }));
  assertEquals(await answerOf(response), {
    processed: 1,
    results: [{ jobId: JOB_ID, status: "retry", error: "Unknown job_type: people_profile_sync" }],
  });
  assertEquals(summary(requests), [PICK, LOG_INSERT, JOB_UPDATE, LOG_INSERT, PICK, ...KICK]);
  assertEquals(logEvents(requests).slice(0, 2), [
    ["job_started", "info", "Processing people_profile_sync (attempt 1)"],
    ["job_failed_retry", "error", "people_profile_sync failed: Unknown job_type: people_profile_sync"],
  ]);
});

Deno.test("automation-worker: campaign_regenerate_full matches no route and is retried as unknown, after its campaign is checked", async () => {
  const job = jobRow({ job_type: "campaign_regenerate_full" });
  const { response, requests } = await fn.call(workerRequest(), routes({ picks: [[job]] }));
  assertEquals(await answerOf(response), {
    processed: 1,
    results: [{ jobId: JOB_ID, status: "retry", error: "Unknown job_type: campaign_regenerate_full" }],
  });
  assertEquals(summary(requests), [PICK, CAMPAIGN_READ, LOG_INSERT, JOB_UPDATE, ...RECONCILE, LOG_INSERT, PICK, ...KICK]);
});

Deno.test("automation-worker: a function that can't be reached is retried with the fetch error", async () => {
  const { response } = await fn.call(
    workerRequest(),
    routes({
      picks: [[jobRow()]],
      target: () => {
        throw new TypeError("error sending request for url");
      },
    }),
  );
  assertEquals(await answerOf(response), {
    processed: 1,
    results: [{ jobId: JOB_ID, status: "retry", error: "error sending request for url" }],
  });
});

Deno.test("automation-worker: a run takes at most two jobs and then counts the queue", async () => {
  const { response, requests } = await fn.call(
    workerRequest(),
    routes({ picks: [[jobRow()], [jobRow({ id: SECOND_JOB_ID })], [jobRow({ id: "never-picked" })]] }),
  );
  assertEquals(await answerOf(response), {
    processed: 2,
    results: [{ jobId: JOB_ID, status: "succeeded" }, { jobId: SECOND_JOB_ID, status: "succeeded" }],
  });
  const lines = summary(requests);
  assertEquals(lines.filter((line) => line === PICK).length, 2);
  assertEquals(lines.at(-1), COUNT);
});

Deno.test("automation-worker: a pick the database refuses ends the run as if nothing were due", async () => {
  const refused: Route = rest("POST", "rpc/pick_next_job", () =>
    Response.json({
      code: "42883",
      details: null,
      hint: "No function matches the given name and argument types.",
      message: "function public.pick_next_job(worker_id => text) does not exist",
    }, { status: 404 }));
  const { response, requests } = await fn.call(workerRequest(), [refused, ...routes().slice(1)]);
  assertEquals(response.status, 200);
  assertEquals(await answerOf(response), { processed: 0, results: [] });
  assertEquals(summary(requests), [PICK, COUNT]);
});

Deno.test("automation-worker: a job row without a job type is retried with the TypeError reading it", async () => {
  const { response, requests, logs } = await fn.call(workerRequest(), routes({ picks: [[jobRow({ job_type: null })]] }));
  assertEquals(response.status, 200);
  const answer = await answerOf(response);
  const [result] = answer.results;
  assert(isRecord(result) && typeof result["error"] === "string", JSON.stringify(answer));
  assertMatch(result["error"], /null/);
  assertEquals({ ...result, error: "" }, { jobId: JOB_ID, status: "retry", error: "" });
  assertEquals(summary(requests), [PICK, JOB_UPDATE, ...RECONCILE, LOG_INSERT, PICK, ...KICK]);
  assertEquals(logEvents(requests)[0], ["job_failed_retry", "error", `null failed: ${result["error"]}`]);
  assertEquals(logs, []);
});
