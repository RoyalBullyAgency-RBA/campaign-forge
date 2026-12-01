// Pins what kick-worker does today: it answers CORS preflight, turns away a
// request without a signed-in user, and for a signed-in user kicks
// automation-worker in the background with the service-role key, logs the
// kick, and answers { ok: true } without waiting for the worker.

import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { loadFunction, type RecordedRequest, type Route } from "../_shared/testing/functionHarness.ts";
import { corsHeaders } from "../_shared/utils.ts";

const URL_BASE = "https://project.example";
const ENV = {
  SUPABASE_URL: URL_BASE,
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
};
const USER_ID = "8d0f7c3e-1f2a-4b5c-9d6e-7f8091a2b3c4";

const fn = await loadFunction("kick-worker", ENV);

function kickRequest(init: { body?: string; authorization?: string } = {}) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (init.authorization !== undefined) headers.set("Authorization", init.authorization);
  return new Request(`${URL_BASE}/functions/v1/kick-worker`, { method: "POST", headers, body: init.body ?? null });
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

/** automation-worker's answer: the jobs it processed. */
const worker: Route = {
  method: "POST",
  url: `${URL_BASE}/functions/v1/automation-worker`,
  respond: () => Response.json({ processed: 0, results: [] }),
};

/** PostgREST's answer to an insert without a select: 201 and no body. */
const logInsert: Route = {
  method: "POST",
  url: `${URL_BASE}/rest/v1/generation_logs`,
  respond: () => new Response(null, { status: 201 }),
};

function summary(requests: RecordedRequest[]) {
  return requests.map((r) => ({ method: r.method, url: r.url, authorization: r.headers["authorization"], apikey: r.headers["apikey"] }));
}

Deno.test("kick-worker: a preflight request gets the CORS headers and nothing is called", async () => {
  const { response, requests } = await fn.call(new Request(`${URL_BASE}/functions/v1/kick-worker`, { method: "OPTIONS" }));
  assertEquals(response.status, 200);
  assertEquals(response.headers.get("Access-Control-Allow-Headers"), corsHeaders["Access-Control-Allow-Headers"]);
  assertEquals(await response.text(), "");
  assertEquals(requests, []);
});

Deno.test("kick-worker: without an Authorization header it answers 401 and calls nothing", async () => {
  const { response, requests } = await fn.call(kickRequest());
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(requests, []);
});

Deno.test("kick-worker: a token auth rejects gets 401 and the worker is not kicked", async () => {
  const rejected: Route = {
    method: "GET",
    url: `${URL_BASE}/auth/v1/user`,
    respond: () =>
      Response.json(
        { code: 403, error_code: "bad_jwt", msg: "invalid JWT: unable to parse or verify signature, token is malformed" },
        { status: 403 },
      ),
  };
  const { response, requests } = await fn.call(kickRequest({ authorization: "Bearer not-a-jwt" }), [rejected]);
  assertEquals(response.status, 401);
  assertEquals(await response.json(), { error: "Unauthorized" });
  assertEquals(summary(requests), [
    { method: "GET", url: `${URL_BASE}/auth/v1/user`, authorization: "Bearer not-a-jwt", apikey: "anon-key" },
  ]);
});

Deno.test("kick-worker: a signed-in user's kick posts to automation-worker with the service-role key and logs it", async () => {
  const { response, requests, logs } = await fn.call(
    kickRequest({ authorization: "Bearer user-jwt", body: JSON.stringify({ campaign_id: "camp-1", job_id: "job-1" }) }),
    [signedIn, worker, logInsert],
  );
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { ok: true });
  assertEquals(summary(requests), [
    { method: "GET", url: `${URL_BASE}/auth/v1/user`, authorization: "Bearer user-jwt", apikey: "anon-key" },
    { method: "POST", url: `${URL_BASE}/functions/v1/automation-worker`, authorization: "Bearer service-role-key", apikey: undefined },
    { method: "POST", url: `${URL_BASE}/rest/v1/generation_logs`, authorization: "Bearer service-role-key", apikey: "service-role-key" },
  ]);
  const kick: unknown = JSON.parse(requests[1]?.body ?? "null");
  assertEquals(typeof kick === "object" && kick !== null && "kicked_at" in kick && typeof kick.kicked_at, "string");
  assertEquals(JSON.parse(requests[2]?.body ?? "null"), {
    user_id: USER_ID,
    campaign_id: "camp-1",
    automation_job_id: "job-1",
    level: "info",
    event_type: "worker_kicked",
    message: "Queue worker invoked after enqueue/resume",
    metadata: {},
  });
  assertEquals(logs, []);
});

Deno.test("kick-worker: without a body the kick is logged with no campaign or job", async () => {
  const { response, requests } = await fn.call(kickRequest({ authorization: "Bearer user-jwt" }), [signedIn, worker, logInsert]);
  assertEquals(await response.json(), { ok: true });
  const log: unknown = JSON.parse(requests[2]?.body ?? "null");
  assertEquals(
    typeof log === "object" && log !== null && "campaign_id" in log && "automation_job_id" in log
      ? [log.campaign_id, log.automation_job_id]
      : log,
    [null, null],
  );
});

Deno.test("harness: a request no route fakes fails the test, even though kickWorker catches the error", async () => {
  await assertRejects(
    () => fn.call(kickRequest({ authorization: "Bearer user-jwt" }), [signedIn, logInsert]),
    Error,
    `the function made unfaked requests:\nPOST ${URL_BASE}/functions/v1/automation-worker`,
  );
});
