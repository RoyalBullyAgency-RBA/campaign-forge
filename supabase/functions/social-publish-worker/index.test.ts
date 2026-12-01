// Pins what social-publish-worker does today: only the service-role key or
// the internal secret may run it; it claims a batch through
// claim_due_social_targets, checks each target's parent post, cancels targets
// whose post was cancelled, calls social-publish-target for the rest one at a
// time, releases the lock when the publisher's answer isn't a known outcome,
// and answers a summary of the batch. The database and social-publish-target
// are faked at fetch, behind the real Supabase client.

import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  INTERNAL_FUNCTION_SECRET: "internal-secret",
};
const POST_ID = "6b2a1d3f-4c5e-4f70-9b8c-1d2e3f4a5b6c";
const TARGET_A = "5a1f0c2e-3b4d-4e6f-8a9b-0c1d2e3f4a5b";
const TARGET_B = "5a1f0c2e-3b4d-4e6f-8a9b-0c1d2e3f4a5c";

const fn = await loadFunction("social-publish-worker", ENV);

function workerRequest(body?: string, authorization = "Bearer internal-secret") {
  return new Request(`${URL_BASE}/functions/v1/social-publish-worker`, {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: body ?? null,
  });
}

/** A row as claim_due_social_targets returns it: the target, now publishing and locked by the caller. */
function claimed(id: string, workerId: string) {
  return {
    id,
    social_post_id: POST_ID,
    meta_account_id: "7c3b2e40-5d6f-4081-8c9d-2e3f4a5b6c7d",
    platform: "facebook_page",
    caption_override: null,
    status: "publishing",
    idempotency_key: `idem-${id}`,
    attempt_count: 1,
    max_attempts: 5,
    next_attempt_at: "2026-11-28T10:00:00Z",
    locked_at: "2026-11-28T10:00:01Z",
    locked_by: workerId,
    instagram_container_id: null,
    external_post_id: null,
    external_permalink: null,
    meta_error_code: null,
    meta_error_subcode: null,
    last_error: null,
    published_at: null,
    created_at: "2026-11-27T10:00:00Z",
    updated_at: "2026-11-28T10:00:01Z",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** claim_due_social_targets claiming the given targets for whichever worker id the call sends. */
function claim(ids: string[]): Route {
  return {
    method: "POST",
    url: `${URL_BASE}/rest/v1/rpc/claim_due_social_targets`,
    respond: async (request) => {
      const args: unknown = await request.json();
      const workerId = isRecord(args) && typeof args["worker_id"] === "string" ? args["worker_id"] : "";
      return Response.json(ids.map((id) => claimed(id, workerId)));
    },
  };
}

function parentPost(status: string): Route {
  return { method: "GET", url: `${URL_BASE}/rest/v1/social_posts`, respond: () => Response.json([{ status }]) };
}

const targetUpdate: Route = {
  method: "PATCH",
  url: `${URL_BASE}/rest/v1/social_post_targets`,
  respond: () => new Response(null, { status: 204 }),
};

/** social-publish-target answering each call with the next of `answers`. */
function publisher(...answers: (() => Response)[]): Route {
  let next = 0;
  return {
    method: "POST",
    url: `${URL_BASE}/functions/v1/social-publish-target`,
    respond: () => {
      const answer = answers[next] ?? answers[answers.length - 1];
      next += 1;
      if (!answer) throw new Error("no publisher answer");
      return answer();
    },
  };
}

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => `${r.method} ${decodeURIComponent(r.url)}`);
}

/** The worker id the call claimed with, read from its claim request. */
function workerIdOf(requests: RecordedRequest[]): string {
  const claimBody: unknown = JSON.parse(requests[0]?.body ?? "null");
  if (!isRecord(claimBody) || typeof claimBody["worker_id"] !== "string") throw new Error("no claim request");
  return claimBody["worker_id"];
}

interface BatchSummary {
  correlation_id: string;
  claimed: number;
  processed: number;
  results: unknown[];
  duration_ms: number;
}

function isBatchSummary(value: unknown): value is BatchSummary {
  return isRecord(value) && typeof value["correlation_id"] === "string" && typeof value["claimed"] === "number" &&
    typeof value["processed"] === "number" && Array.isArray(value["results"]) && typeof value["duration_ms"] === "number";
}

async function batch(response: Response): Promise<BatchSummary> {
  const answer: unknown = await response.json();
  if (!isBatchSummary(answer)) throw new Error(`not a batch summary: ${JSON.stringify(answer)}`);
  return answer;
}

const published = () => Response.json({ published: true, target_id: TARGET_A, external_id: "102030405060708_9" });

Deno.test("social-publish-worker: a preflight request gets the CORS headers, another method 405, and nothing is called", async () => {
  const preflight = await fn.call(new Request(`${URL_BASE}/functions/v1/social-publish-worker`, { method: "OPTIONS" }));
  assertEquals(await preflight.response.text(), "ok");
  assertEquals(preflight.response.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  const get = await fn.call(new Request(`${URL_BASE}/functions/v1/social-publish-worker`, { method: "GET" }));
  assertEquals(get.response.status, 405);
  assertEquals(await get.response.json(), { error: "Method not allowed" });
  assertEquals([...preflight.requests, ...get.requests], []);
});

Deno.test("social-publish-worker: callers without the service-role key or internal secret get 401 and nothing runs", async () => {
  const cases: [string, string][] = [
    ["", "Missing Authorization"],
    ["Bearer anon-key", "Publishable/anon keys are not accepted for internal functions"],
    ["Bearer some-user-jwt", "Unauthorized"],
  ];
  for (const [authorization, error] of cases) {
    const { response, requests } = await fn.call(workerRequest(undefined, authorization));
    assertEquals(response.status, 401);
    assertEquals(await response.json(), { error });
    assertEquals(requests, []);
  }
});

Deno.test("social-publish-worker: with nothing due it claims a batch of 10 and answers an empty summary", async () => {
  const { response, requests, logs } = await fn.call(workerRequest(), [claim([])]);
  assertEquals(response.status, 200);
  const answer = await batch(response);
  assertMatch(answer.correlation_id, /^spw_[0-9a-z]+_[0-9a-z]{1,6}$/);
  assertEquals({ ...answer, correlation_id: "", duration_ms: 0 }, {
    correlation_id: "",
    claimed: 0,
    processed: 0,
    results: [],
    duration_ms: 0,
  });
  assertEquals(summary(requests), [`POST ${URL_BASE}/rest/v1/rpc/claim_due_social_targets`]);
  assertEquals(JSON.parse(requests[0]?.body ?? "null"), { worker_id: `spw:${answer.correlation_id}`, batch_size: 10 });
  assertEquals(requests[0]?.headers["authorization"], "Bearer service-role-key");
  assertEquals(logs, [{ level: "log", args: [`[social-publish-worker] ${answer.correlation_id} start batch=10`] }]);
});

Deno.test("social-publish-worker: a requested batch is floored and capped at 10; zero, negative or non-numbers keep 10", async () => {
  const cases: [string, number][] = [
    [JSON.stringify({ batch: 3 }), 3],
    [JSON.stringify({ batch: 2.7 }), 2],
    [JSON.stringify({ batch: 50 }), 10],
    [JSON.stringify({ batch: 0 }), 10],
    [JSON.stringify({ batch: -4 }), 10],
    [JSON.stringify({ batch: "5" }), 10],
    ["not json", 10],
  ];
  for (const [body, size] of cases) {
    const { requests } = await fn.call(workerRequest(body), [claim([])]);
    const claimBody: unknown = JSON.parse(requests[0]?.body ?? "null");
    assertEquals(isRecord(claimBody) ? claimBody["batch_size"] : claimBody, size, body);
  }
});

Deno.test("social-publish-worker: a claim the database refuses answers 500 with the correlation id and logs the reason", async () => {
  const refused: Route = {
    method: "POST",
    url: `${URL_BASE}/rest/v1/rpc/claim_due_social_targets`,
    respond: () =>
      Response.json({ code: "42501", details: null, hint: null, message: "permission denied for function claim_due_social_targets" }, {
        status: 403,
      }),
  };
  const { response, logs } = await fn.call(workerRequest(), [refused]);
  assertEquals(response.status, 500);
  const answer: unknown = await response.json();
  const correlationId = isRecord(answer) && typeof answer["correlation_id"] === "string" ? answer["correlation_id"] : "";
  assertEquals(answer, { error: "claim_failed", correlation_id: correlationId });
  assertEquals(logs.at(-1), {
    level: "error",
    args: [`[social-publish-worker] ${correlationId} claim failed: permission denied for function claim_due_social_targets`],
  });
});

Deno.test("social-publish-worker: a claimed target is published through social-publish-target with the service-role key and its worker id", async () => {
  const { response, requests, logs } = await fn.call(workerRequest(), [claim([TARGET_A]), parentPost("scheduled"), publisher(published)]);
  const answer = await batch(response);
  const workerId = workerIdOf(requests);
  assertEquals(workerId, `spw:${answer.correlation_id}`);
  assertEquals({ ...answer, duration_ms: 0 }, {
    correlation_id: answer.correlation_id,
    claimed: 1,
    processed: 1,
    results: [{ target_id: TARGET_A, status: "published" }],
    duration_ms: 0,
  });
  assertEquals(summary(requests), [
    `POST ${URL_BASE}/rest/v1/rpc/claim_due_social_targets`,
    `GET ${URL_BASE}/rest/v1/social_posts?select=status&id=eq.${POST_ID}`,
    `POST ${URL_BASE}/functions/v1/social-publish-target`,
  ]);
  const call = requests[2];
  assertEquals(call?.headers["authorization"], "Bearer service-role-key");
  assertEquals(call?.headers["x-correlation-id"], answer.correlation_id);
  assertEquals(call?.headers["content-type"], "application/json");
  assertEquals(JSON.parse(call?.body ?? "null"), { target_id: TARGET_A, worker_id: workerId });
  assertEquals(logs.map((l) => l.level), ["log", "log", "log"]);
  assertEquals(logs[1]?.args, [`[social-publish-worker] ${answer.correlation_id} target=${TARGET_A} -> published`]);
  assertMatch(String(logs[2]?.args[0]), new RegExp(`^\\[social-publish-worker\\] ${answer.correlation_id} done 1/1 in \\d+ms$`));
});

Deno.test("social-publish-worker: each publisher outcome is reported, and only an unknown or non-2xx answer releases the lock", async () => {
  const cases: [() => Response, string, boolean][] = [
    [() => Response.json({ retry_scheduled: true, target_id: TARGET_A, next_attempt_at: "2026-11-28T10:01:00.000Z" }), "retry_scheduled", false],
    [() => Response.json({ failed: true, target_id: TARGET_A, reason: "Post is missing its media reference." }), "failed", false],
    [() => Response.json({ skipped: "already_published", target_id: TARGET_A }), "skipped", false],
    [() => Response.json({ reconciled: "external_post_id_present", target_id: TARGET_A }), "reconciled", false],
    [() => Response.json({ error: "Target is claimed by another worker", claimed_by: "spw:other" }, { status: 409 }), "http_409", true],
    [() => Response.json({ error: "Unexpected server error", details: "boom" }, { status: 500 }), "http_500", true],
    [() => Response.json({ ok: true }), "http_200", true],
    [() => new Response("not json", { status: 200 }), "http_200", true],
    [() => new Response(null, { status: 502 }), "http_502", true],
  ];
  for (const [answer, status, released] of cases) {
    const { response, requests } = await fn.call(workerRequest(), [
      claim([TARGET_A]),
      parentPost("scheduled"),
      publisher(answer),
      targetUpdate,
    ]);
    const result = await batch(response);
    assertEquals(result.results, [{ target_id: TARGET_A, status }], status);
    assertEquals(result.processed, 1);
    const releases = requests.filter((r) => r.method === "PATCH");
    assertEquals(releases.length, released ? 1 : 0, status);
  }
});

Deno.test("social-publish-worker: a release puts the target back to retry_wait a minute out, only while this worker still holds it", async () => {
  const { requests } = await fn.call(workerRequest(), [
    claim([TARGET_A]),
    parentPost("scheduled"),
    publisher(() => new Response(null, { status: 500 })),
    targetUpdate,
  ]);
  const workerId = workerIdOf(requests);
  const release = requests.at(-1);
  assertEquals(
    release && decodeURIComponent(release.url),
    `${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_A}&locked_by=eq.${workerId}&status=eq.publishing`,
  );
  const body: unknown = JSON.parse(release?.body ?? "null");
  const nextAttempt = isRecord(body) && typeof body["next_attempt_at"] === "string" ? Date.parse(body["next_attempt_at"]) : NaN;
  assertEquals(isRecord(body) ? { ...body, next_attempt_at: "<time>" } : body, {
    status: "retry_wait",
    locked_at: null,
    locked_by: null,
    next_attempt_at: "<time>",
  });
  const wait = nextAttempt - Date.now();
  assert(wait > 55_000 && wait <= 60_000, `waits ${String(wait)}ms`);
});

Deno.test("social-publish-worker: a target whose post was cancelled is cancelled without calling the publisher", async () => {
  const { response, requests } = await fn.call(workerRequest(), [claim([TARGET_A]), parentPost("cancelled"), targetUpdate]);
  const answer = await batch(response);
  assertEquals(answer.results, [{ target_id: TARGET_A, status: "cancelled" }]);
  assertEquals(answer.processed, 1);
  const workerId = workerIdOf(requests);
  assertEquals(summary(requests).slice(2), [
    `PATCH ${URL_BASE}/rest/v1/social_post_targets?id=eq.${TARGET_A}&locked_by=eq.${workerId}`,
  ]);
  assertEquals(JSON.parse(requests[2]?.body ?? "null"), {
    status: "cancelled",
    locked_at: null,
    locked_by: null,
    last_error: "Parent post cancelled before publish",
  });
});

Deno.test("social-publish-worker: a cancel the database refuses is logged and the target still reported cancelled", async () => {
  const refused: Route = {
    method: "PATCH",
    url: `${URL_BASE}/rest/v1/social_post_targets`,
    respond: () => Response.json({ code: "42501", details: null, hint: null, message: "permission denied" }, { status: 403 }),
  };
  const { response, logs } = await fn.call(workerRequest(), [claim([TARGET_A]), parentPost("cancelled"), refused]);
  const answer = await batch(response);
  assertEquals(answer.results, [{ target_id: TARGET_A, status: "cancelled" }]);
  assertEquals(logs.find((l) => l.level === "error")?.args, [
    `[social-publish-worker] ${answer.correlation_id} cancel-target failed for ${TARGET_A}: permission denied`,
  ]);
});

Deno.test("social-publish-worker: a parent post it can't read releases the target, which isn't counted as processed", async () => {
  const unreadable: Route = {
    method: "GET",
    url: `${URL_BASE}/rest/v1/social_posts`,
    respond: () => Response.json({ code: "57014", details: null, hint: null, message: "canceling statement due to statement timeout" }, {
      status: 500,
    }),
  };
  const { response, requests, logs } = await fn.call(workerRequest(), [claim([TARGET_A]), unreadable, targetUpdate]);
  const answer = await batch(response);
  assertEquals(answer.claimed, 1);
  assertEquals(answer.processed, 0);
  assertEquals(answer.results, [{ target_id: TARGET_A, status: "released", detail: "parent read failed" }]);
  assertEquals(requests.map((r) => r.method), ["POST", "GET", "PATCH"]);
  assertEquals(logs.find((l) => l.level === "error")?.args, [
    `[social-publish-worker] ${answer.correlation_id} parent read failed for ${TARGET_A}: canceling statement due to statement timeout`,
  ]);
});

Deno.test("social-publish-worker: targets are published one after another, and one that fails doesn't stop the batch", async () => {
  const { response, requests } = await fn.call(workerRequest(), [
    claim([TARGET_A, TARGET_B]),
    parentPost("scheduled"),
    publisher(() => new Response(null, { status: 500 }), published),
    targetUpdate,
  ]);
  const answer = await batch(response);
  assertEquals(answer.claimed, 2);
  assertEquals(answer.processed, 2);
  assertEquals(answer.results, [{ target_id: TARGET_A, status: "http_500" }, { target_id: TARGET_B, status: "published" }]);
  assertEquals(requests.map((r) => `${r.method} ${new URL(r.url).pathname}`), [
    "POST /rest/v1/rpc/claim_due_social_targets",
    "GET /rest/v1/social_posts",
    "POST /functions/v1/social-publish-target",
    "PATCH /rest/v1/social_post_targets",
    "GET /rest/v1/social_posts",
    "POST /functions/v1/social-publish-target",
  ]);
  const bodies = requests.filter((r) => r.url.endsWith("/social-publish-target")).map((r): unknown => JSON.parse(r.body));
  assertEquals(bodies.map((b) => isRecord(b) ? b["target_id"] : b), [TARGET_A, TARGET_B]);
});

Deno.test("social-publish-worker: the internal secret may run it, and the publisher is still called with the service-role key", async () => {
  const { requests } = await fn.call(workerRequest(undefined, "Bearer internal-secret"), [
    claim([TARGET_A]),
    parentPost("scheduled"),
    publisher(published),
  ]);
  assertEquals(requests.map((r) => r.headers["authorization"]), [
    "Bearer service-role-key",
    "Bearer service-role-key",
    "Bearer service-role-key",
  ]);
});
